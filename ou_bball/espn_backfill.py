"""Backfill historical Oakland Men's Basketball seasons (2004-05 through 2007-08) from ESPN's API.

goldengrizzlies.com box score/play-by-play coverage begins in 2008-09. ESPN's public
API provides complete team and individual player 3-point box scores going back to
2004-05 (plus full play-by-play on select marquee/tournament games). This module
converts ESPN game summaries into our standard Schema v2 JSON format under build/.
"""

from __future__ import annotations

import concurrent.futures
import datetime
import json
import logging
import os
import re
import urllib.request
from dataclasses import dataclass
from typing import Any, Optional

from ou_bball.config import DEFAULT_BUILD_DIR, USER_AGENT
from ou_bball.normalize import normalize_opponent_name, normalize_player_name

logger = logging.getLogger(__name__)

ESPN_OAKLAND_TEAM_ID = "2473"
ESPN_BACKFILL_SEASONS: tuple[str, ...] = ("2004-05", "2005-06", "2006-07", "2007-08")

ESPN_SCHEDULE_URL = (
    "https://site.api.espn.com/apis/site/v2/sports/basketball/"
    "mens-college-basketball/teams/{team_id}/schedule?season={season_year}&seasontype={season_type}"
)
ESPN_SUMMARY_URL = (
    "https://site.api.espn.com/apis/site/v2/sports/basketball/"
    "mens-college-basketball/summary?event={event_id}"
)


@dataclass
class BackfillSummary:
    season: str
    fetched: int = 0
    cached: int = 0
    pbp_games: int = 0
    boxscore_only: int = 0
    skipped: int = 0
    failed: int = 0


def _season_to_espn_year(season: str) -> int:
    start_year = int(season.split("-")[0])
    return start_year + 1


def _utc_iso_to_et_date(utc_iso: str) -> str:
    dt = datetime.datetime.fromisoformat(utc_iso.replace("Z", "+00:00"))
    return (dt - datetime.timedelta(hours=5)).strftime("%Y-%m-%d")


def _fetch_json(url: str, timeout: int = 20) -> dict[str, Any]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _parse_made_att(val: Any) -> tuple[Optional[int], Optional[int]]:
    if not val:
        return None, None
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)\s*$", str(val))
    if not m:
        return None, None
    return int(m.group(1)), int(m.group(2))


def _sanitize_slug(text: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")
    return slug[:40] or "Opponent"


def _parse_espn_plays(
    raw_plays: list[dict[str, Any]],
    oak_is_home: bool,
    opp_label: str,
) -> list[dict[str, Any]]:
    """Convert ESPN play-by-play array into Schema v2 plays list."""
    plays: list[dict[str, Any]] = []
    for p in raw_plays or []:
        if not isinstance(p, dict):
            continue
        period = (p.get("period") or {}).get("number")
        if not isinstance(period, int) or period < 1:
            continue
        clock = str((p.get("clock") or {}).get("displayValue") or "").strip()
        text = str(p.get("text") or "").strip()
        if not text:
            continue

        team_id = str((p.get("team") or {}).get("id") or "")
        if team_id == ESPN_OAKLAND_TEAM_ID:
            side = "oakland"
            team_lbl = "OAK"
        elif team_id:
            side = "opponent"
            team_lbl = opp_label
        else:
            continue

        home_sc = p.get("homeScore")
        away_sc = p.get("awayScore")
        score_dict: Optional[dict[str, int]] = None
        if isinstance(home_sc, int) and isinstance(away_sc, int):
            oak_sc = home_sc if oak_is_home else away_sc
            opp_sc = away_sc if oak_is_home else home_sc
            score_dict = {"OAK": oak_sc, opp_label: opp_sc}

        low = text.lower()
        is_3pt = bool(p.get("shootingPlay")) and (
            "three point" in low or "3-point" in low or "3pt" in low or p.get("scoreValue") == 3
        )
        is_off_reb = "offensive rebound" in low

        if is_3pt:
            made = bool(p.get("scoringPlay")) or " made " in low
            # Format: "Brandon Cassise made Three Point Jumper. Assisted by Johnathon Jones."
            m_player = re.match(r"^(.+?)\s+(?:made|missed)\s+", text, re.I)
            shooter = normalize_player_name(m_player.group(1)) if m_player else "Unknown"
            plays.append(
                {
                    "period": period,
                    "clock": clock,
                    "team": team_lbl,
                    "team_side": side,
                    "player": shooter or "Unknown",
                    "event_type": "shot",
                    "shot_type": "3pt",
                    "shot_result": "made" if made else "missed",
                    "event_detail": text,
                    "score": score_dict,
                    "raw_text": text,
                }
            )
            if made:
                m_ast = re.search(r"Assisted by\s+([^.]+)", text, re.I)
                if m_ast:
                    assister = normalize_player_name(m_ast.group(1))
                    if assister:
                        plays.append(
                            {
                                "period": period,
                                "clock": clock,
                                "team": team_lbl,
                                "team_side": side,
                                "player": assister,
                                "event_type": "assist",
                                "shot_type": None,
                                "shot_result": None,
                                "event_detail": f"ASSIST by {assister}",
                                "score": score_dict,
                                "raw_text": text,
                            }
                        )
        elif is_off_reb:
            m_reb = re.match(r"^(.+?)\s+Offensive Rebound", text, re.I)
            reb_player = normalize_player_name(m_reb.group(1)) if m_reb else "Team"
            plays.append(
                {
                    "period": period,
                    "clock": clock,
                    "team": team_lbl,
                    "team_side": side,
                    "player": reb_player or "Team",
                    "event_type": "rebound",
                    "shot_type": None,
                    "shot_result": None,
                    "event_detail": f"REBOUND OFF by {reb_player or 'TEAM'}",
                    "score": score_dict,
                    "raw_text": text,
                }
            )
        elif p.get("shootingPlay") or "turnover" in low or "defensive rebound" in low:
            ev_type = "shot" if p.get("shootingPlay") else ("turnover" if "turnover" in low else "rebound")
            shot_type = None
            shot_result = None
            if ev_type == "shot":
                shot_type = "ft" if "free throw" in low else "2pt"
                shot_result = "made" if (bool(p.get("scoringPlay")) or " made " in low) else "missed"
            plays.append(
                {
                    "period": period,
                    "clock": clock,
                    "team": team_lbl,
                    "team_side": side,
                    "player": "Team",
                    "event_type": ev_type,
                    "shot_type": shot_type,
                    "shot_result": shot_result,
                    "event_detail": text,
                    "score": score_dict,
                    "raw_text": text,
                }
            )

    return plays


def parse_espn_game_summary(
    season: str,
    event_id: str,
    event_date_iso: str,
    comp: dict[str, Any],
    summary: dict[str, Any],
) -> Optional[dict[str, Any]]:
    """Convert an ESPN game summary payload into a Schema v2 game JSON dict."""
    date_str = _utc_iso_to_et_date(event_date_iso)
    # Exclude October exhibitions
    if re.match(r"^\d{4}-10-", date_str):
        return None

    oak_score: Optional[int] = None
    opp_score: Optional[int] = None
    oak_is_home = False
    location = "Home"
    result: Optional[str] = None
    opp_raw = "Unknown"
    opp_rank: Optional[int] = None
    opp_abbr = "OPP"

    for c in comp.get("competitors") or []:
        cid = str(c.get("id") or (c.get("team") or {}).get("id") or "")
        sc_raw = c.get("score")
        sc_val: Optional[int] = None
        if isinstance(sc_raw, dict):
            val = sc_raw.get("value")
            sc_val = int(val) if val is not None else None
        elif sc_raw is not None and str(sc_raw).isdigit():
            sc_val = int(str(sc_raw))

        if cid == ESPN_OAKLAND_TEAM_ID:
            oak_score = sc_val
            oak_is_home = c.get("homeAway") == "home"
            if comp.get("neutralSite"):
                location = "Neutral"
            elif c.get("homeAway") == "away":
                location = "Away"
            else:
                location = "Home"
            if c.get("winner") is True:
                result = "W"
            elif c.get("winner") is False:
                result = "L"
        else:
            opp_score = sc_val
            t_info = c.get("team") or {}
            opp_raw = (
                t_info.get("location")
                or t_info.get("shortDisplayName")
                or t_info.get("displayName")
                or "Unknown"
            )
            opp_abbr = str(t_info.get("abbreviation") or "OPP").upper()
            cr = (c.get("curatedRank") or {}).get("current")
            if isinstance(cr, int) and 1 <= cr <= 25:
                opp_rank = cr

    if result is None and oak_score is not None and opp_score is not None:
        result = "W" if oak_score > opp_score else ("L" if oak_score < opp_score else None)

    # Team 3-point box score totals
    oak_3pm: Optional[int] = None
    oak_3pa: Optional[int] = None
    opp_3pm: Optional[int] = None
    opp_3pa: Optional[int] = None

    for tb in (summary.get("boxscore") or {}).get("teams") or []:
        tid = str((tb.get("team") or {}).get("id") or "")
        stats = {s.get("name"): s.get("displayValue") for s in tb.get("statistics") or []}
        raw_3pt = stats.get("threePointFieldGoalsMade-threePointFieldGoalsAttempted")
        m3, a3 = _parse_made_att(raw_3pt)
        if tid == ESPN_OAKLAND_TEAM_ID:
            oak_3pm, oak_3pa = m3, a3
        else:
            opp_3pm, opp_3pa = m3, a3

    # Individual Oakland player 3PT stats & roster
    oak_roster: list[str] = []
    boxscore_player_3pt: list[dict[str, Any]] = []
    sum_p_m = 0
    sum_p_a = 0
    has_player_3pt = False

    for pb in (summary.get("boxscore") or {}).get("players") or []:
        tid = str((pb.get("team") or {}).get("id") or "")
        if tid != ESPN_OAKLAND_TEAM_ID:
            continue
        for stat_grp in pb.get("statistics") or []:
            names = [str(n).upper() for n in stat_grp.get("names") or []]
            idx_3pt = names.index("3PT") if "3PT" in names else -1
            for ath in stat_grp.get("athletes") or []:
                pname = normalize_player_name((ath.get("athlete") or {}).get("displayName"))
                if not pname:
                    continue
                if pname not in oak_roster:
                    oak_roster.append(pname)
                st_vals = ath.get("stats") or []
                if idx_3pt >= 0 and idx_3pt < len(st_vals):
                    pm, pa = _parse_made_att(st_vals[idx_3pt])
                    if pm is not None and pa is not None:
                        has_player_3pt = True
                        sum_p_m += pm
                        sum_p_a += pa
                        if pa > 0 or pm > 0:
                            boxscore_player_3pt.append({"player": pname, "made": pm, "attempts": pa})

    if oak_3pm is None and has_player_3pt:
        oak_3pm, oak_3pa = sum_p_m, sum_p_a

    # Skip games with no 3-point data at all
    if oak_3pm is None:
        return None

    opp_norm = normalize_opponent_name(opp_raw)
    if opp_abbr == "OAK":
        opp_abbr = "OPP"

    raw_plays = summary.get("plays") or []
    plays = _parse_espn_plays(raw_plays, oak_is_home=oak_is_home, opp_label=opp_abbr) if raw_plays else []
    # Only mark pbp_available=True if ESPN PBP actually has Oakland 3PT plays matching at least 1 make (or boxscore 0)
    pbp_oak_3pm = sum(1 for p in plays if p.get("team_side") == "oakland" and p.get("shot_type") == "3pt" and p.get("shot_result") == "made")
    pbp_available = bool(len(plays) >= 10 and (pbp_oak_3pm > 0 or oak_3pm == 0))

    boxscore_url = f"https://www.espn.com/mens-college-basketball/boxscore/_/gameId/{event_id}"

    return {
        "schema_version": 2,
        "season": season,
        "game_date": date_str,
        "game_id": f"espn_{event_id}",
        "opponent_raw": f"#{opp_rank} {opp_raw}" if opp_rank else opp_raw,
        "opponent": opp_norm,
        "opponent_rank": opp_rank,
        "location": location,
        "is_exhibition": False,
        "result": result,
        "oakland_score": oak_score,
        "opponent_score": opp_score,
        "boxscore_url": boxscore_url,
        "source_url": boxscore_url,
        "parser": "espn_pbp" if pbp_available else "espn_boxscore",
        "pbp_available": pbp_available,
        "oakland_team_label": "OAK",
        "opponent_team_label": opp_norm,
        "oakland_roster": oak_roster,
        "boxscore_3pt": {
            "oakland_3pm": oak_3pm,
            "oakland_3pa": oak_3pa,
            "opponent_3pm": opp_3pm,
            "opponent_3pa": opp_3pa,
        },
        "boxscore_player_3pt": boxscore_player_3pt,
        "plays": plays if pbp_available else [],
    }


def backfill_espn_season(
    season: str,
    build_dir: str = DEFAULT_BUILD_DIR,
    force: bool = False,
    workers: int = 6,
) -> BackfillSummary:
    """Fetch and cache all completed Oakland games for a historical season from ESPN."""
    summary_stat = BackfillSummary(season=season)
    espn_year = _season_to_espn_year(season)
    season_dir = os.path.join(build_dir, season)
    os.makedirs(season_dir, exist_ok=True)

    events_by_id: dict[str, dict[str, Any]] = {}
    for stype in (2, 3):
        try:
            sched = _fetch_json(
                ESPN_SCHEDULE_URL.format(team_id=ESPN_OAKLAND_TEAM_ID, season_year=espn_year, season_type=stype)
            )
        except Exception as exc:
            logger.warning("ESPN schedule fetch failed for %s (seasontype=%d): %s", season, stype, exc)
            continue
        for ev in sched.get("events") or []:
            eid = str(ev.get("id") or "")
            if not eid or eid in events_by_id:
                continue
            comps = ev.get("competitions") or []
            if not comps:
                continue
            if not ((comps[0].get("status") or {}).get("type") or {}).get("completed"):
                continue
            events_by_id[eid] = ev

    existing_ids: set[str] = set()
    if not force:
        for fn in os.listdir(season_dir):
            m = re.search(r"_espn_(\d+)_", fn)
            if m:
                existing_ids.add(m.group(1))

    to_fetch: list[dict[str, Any]] = []
    for eid, ev in sorted(events_by_id.items(), key=lambda kv: kv[1].get("date", "")):
        if eid in existing_ids and not force:
            summary_stat.cached += 1
            continue
        to_fetch.append(ev)

    def _worker(ev: dict[str, Any]) -> tuple[str, Optional[dict[str, Any]]]:
        eid = str(ev["id"])
        summ = _fetch_json(ESPN_SUMMARY_URL.format(event_id=eid))
        rec = parse_espn_game_summary(season, eid, ev["date"], ev["competitions"][0], summ)
        return eid, rec

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(_worker, ev): ev for ev in to_fetch}
        for fut in concurrent.futures.as_completed(futs):
            ev = futs[fut]
            try:
                eid, rec = fut.result()
                if rec is None:
                    summary_stat.skipped += 1
                    continue
                fname = f"{rec['game_date']}_espn_{eid}_{_sanitize_slug(rec['opponent'])}.json"
                out_path = os.path.join(season_dir, fname)
                with open(out_path, "w", encoding="utf-8") as f:
                    json.dump(rec, f, indent=2, ensure_ascii=False)
                summary_stat.fetched += 1
                if rec["pbp_available"]:
                    summary_stat.pbp_games += 1
                else:
                    summary_stat.boxscore_only += 1
            except Exception as exc:
                logger.warning("Failed ESPN backfill for %s event %s: %s", season, ev.get("id"), exc)
                summary_stat.failed += 1

    logger.info(
        "ESPN backfill %s: %d fetched (%d PBP, %d boxscore-only), %d cached, %d skipped, %d failed",
        season,
        summary_stat.fetched,
        summary_stat.pbp_games,
        summary_stat.boxscore_only,
        summary_stat.cached,
        summary_stat.skipped,
        summary_stat.failed,
    )
    return summary_stat


def backfill_espn_seasons(
    seasons: tuple[str, ...] = ESPN_BACKFILL_SEASONS,
    build_dir: str = DEFAULT_BUILD_DIR,
    force: bool = False,
    workers: int = 6,
) -> list[BackfillSummary]:
    """Backfill multiple historical seasons from ESPN."""
    return [
        backfill_espn_season(season=s, build_dir=build_dir, force=force, workers=workers)
        for s in seasons
    ]
