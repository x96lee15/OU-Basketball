"""Live NCAA Division I longest active 3-point streak tracker.

Anchors the top 12 active NCAA Division I programs (Top 10 plus #11-#12 buffer
teams in case any Top 10 streak snaps) to verified SID game notes, then queries
ESPN's public schedule and box-score API for every completed game after the
anchor date to increment streaks, flag close calls (<= 2 made 3s), and detect
streak-ending 0-for-X games automatically.
"""

from __future__ import annotations

import concurrent.futures
import datetime
import json
import logging
import os
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Optional

from ou_bball.config import (
    DEFAULT_NCAA_STREAKS_CACHE,
    STREAK_ANCHOR_COUNT,
    STREAK_ANCHOR_DATE,
    STREAK_LAST_ZERO_DATE,
    STREAK_LAST_ZERO_OPPONENT,
    USER_AGENT,
)

logger = logging.getLogger(__name__)

ESPN_SCHEDULE_URL = (
    "https://site.api.espn.com/apis/site/v2/sports/basketball/"
    "mens-college-basketball/teams/{team_id}/schedule?season={season_year}"
)
ESPN_SUMMARY_URL = (
    "https://site.api.espn.com/apis/site/v2/sports/basketball/"
    "mens-college-basketball/summary?event={event_id}"
)

NCAA_STREAK_SOURCE_NOTE = (
    "Baselines anchored to Creighton Athletic Communications national SID game notes "
    "(through 2026-11-24) and Oakland Athletic Communications game notes; "
    "subsequent games verified live via ESPN box scores."
)


@dataclass(frozen=True)
class TrackedProgram:
    school: str
    espn_id: str
    abbr: str
    conference: str
    anchor_date: str
    anchor_count: int
    last_zero_date: Optional[str] = None
    last_zero_note: str = ""
    is_oakland: bool = False


# Top 12 active NCAA Division I 3-point streaks (anchored through 2026-11-24 via
# Creighton SID national game notes; Oakland anchored to OU official game notes).
# Tracking 12 programs ensures a complete Top 10 even if 1-2 streaks snap.
NCAA_TRACKED_PROGRAMS: tuple[TrackedProgram, ...] = (
    TrackedProgram(
        school="Duke",
        espn_id="150",
        abbr="DUKE",
        conference="ACC",
        anchor_date="2026-11-24",
        anchor_count=1308,
        last_zero_date="1989-12-30",
        last_zero_note="vs. Hawaii",
    ),
    TrackedProgram(
        school="UNLV",
        espn_id="2439",
        abbr="UNLV",
        conference="Mountain West",
        anchor_date="2026-11-24",
        anchor_count=1302,
        last_zero_date=None,
        last_zero_note="Every game since 3PT line began (1986–87)",
    ),
    TrackedProgram(
        school="East Tennessee State",
        espn_id="2193",
        abbr="ETSU",
        conference="SoCon",
        anchor_date="2026-11-24",
        anchor_count=1231,
        last_zero_date="1987-02-16",
        last_zero_note="vs. Davidson (0–8)",
    ),
    TrackedProgram(
        school="Oakland",
        espn_id="2473",
        abbr="OAK",
        conference="Horizon League",
        anchor_date=STREAK_ANCHOR_DATE,
        anchor_count=STREAK_ANCHOR_COUNT,
        last_zero_date=STREAK_LAST_ZERO_DATE,
        last_zero_note=f"vs. {STREAK_LAST_ZERO_OPPONENT}",
        is_oakland=True,
    ),
    TrackedProgram(
        school="Texas",
        espn_id="251",
        abbr="TEX",
        conference="SEC",
        anchor_date="2026-11-24",
        anchor_count=1204,
        last_zero_date=None,
        last_zero_note="Active D-I streak (since Dec. 1990)",
    ),
    TrackedProgram(
        school="Pacific",
        espn_id="279",
        abbr="PAC",
        conference="WCC",
        anchor_date="2026-11-24",
        anchor_count=1200,
        last_zero_date=None,
        last_zero_note="Active D-I streak (since Feb. 1989)",
    ),
    TrackedProgram(
        school="Marshall",
        espn_id="276",
        abbr="MRSH",
        conference="Sun Belt",
        anchor_date="2026-11-24",
        anchor_count=1137,
        last_zero_date=None,
        last_zero_note="Active D-I streak (since Feb. 1989)",
    ),
    TrackedProgram(
        school="Gonzaga",
        espn_id="2250",
        abbr="GONZ",
        conference="Pac-12",
        anchor_date="2026-11-24",
        anchor_count=1134,
        last_zero_date=None,
        last_zero_note="Active D-I streak (since Jan. 1993)",
    ),
    TrackedProgram(
        school="Princeton",
        espn_id="163",
        abbr="PRIN",
        conference="Ivy League",
        anchor_date="2026-11-24",
        anchor_count=1115,
        last_zero_date=None,
        last_zero_note="Every game since 3PT line began (1986–87)",
    ),
    TrackedProgram(
        school="Creighton",
        espn_id="156",
        abbr="CREI",
        conference="Big East",
        anchor_date="2026-11-24",
        anchor_count=1096,
        last_zero_date="1993-02-20",
        last_zero_note="at Illinois State (0–5)",
    ),
    TrackedProgram(
        school="Long Island",
        espn_id="112358",
        abbr="LIU",
        conference="NEC",
        anchor_date="2026-11-24",
        anchor_count=1090,
        last_zero_date=None,
        last_zero_note="Active D-I streak",
    ),
    TrackedProgram(
        school="Mount St. Mary's",
        espn_id="116",
        abbr="MSM",
        conference="MAAC",
        anchor_date="2026-11-24",
        anchor_count=1078,
        last_zero_date=None,
        last_zero_note="Active D-I streak",
    ),
)


def _utc_iso_to_et_date(utc_iso: str) -> str:
    """Convert an ESPN UTC ISO timestamp to US Eastern calendar date (YYYY-MM-DD)."""
    dt = datetime.datetime.fromisoformat(utc_iso.replace("Z", "+00:00"))
    et = dt - datetime.timedelta(hours=5)
    return et.strftime("%Y-%m-%d")


def _utc_iso_to_et_time(utc_iso: str, time_valid: bool = True) -> Optional[str]:
    """Convert an ESPN UTC ISO timestamp to a readable US Eastern tip-off time (e.g. '7:00 PM ET')."""
    if not time_valid or not utc_iso:
        return None
    try:
        dt = datetime.datetime.fromisoformat(utc_iso.replace("Z", "+00:00"))
    except ValueError:
        return None
    et = dt - datetime.timedelta(hours=5)
    if et.hour == 0 and et.minute == 0:
        return None
    hour12 = et.hour % 12 or 12
    ampm = "PM" if et.hour >= 12 else "AM"
    return f"{hour12}:{et.minute:02d} {ampm} ET"


def _today_et_date() -> str:
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    return (now_utc - datetime.timedelta(hours=5)).strftime("%Y-%m-%d")


def _current_espn_season_years(anchor_date: str) -> list[int]:
    """Return ESPN ending season years covering anchor_date through today (e.g. [2027])."""
    anchor_y = int(anchor_date[:4])
    anchor_m = int(anchor_date[5:7])
    start_season = anchor_y + 1 if anchor_m >= 10 else anchor_y

    now = datetime.datetime.now(datetime.timezone.utc)
    end_season = now.year + 1 if now.month >= 10 else now.year
    return list(range(start_season, max(start_season, end_season) + 1))


def _fetch_json(url: str, timeout: int = 20) -> dict[str, Any]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _parse_made_att(val: Optional[str]) -> tuple[Optional[int], Optional[int]]:
    if not val:
        return None, None
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)\s*$", str(val))
    if not m:
        return None, None
    return int(m.group(1)), int(m.group(2))


def _clean_conference_name(standing_summary: str, fallback: str) -> str:
    if not standing_summary:
        return fallback
    m = re.search(r"\bin\s+(.+)$", standing_summary.strip(), re.I)
    if not m:
        return fallback
    conf = m.group(1).strip()
    aliases = {
        "Horizon": "Horizon League",
        "Ivy": "Ivy League",
        "Metro": "MAAC",
        "Mountain West": "Mountain West",
        "Big East": "Big East",
        "Sun Belt": "Sun Belt",
    }
    return aliases.get(conf, conf)


def _format_score_high_first(score_a: Optional[int], score_b: Optional[int]) -> Optional[str]:
    if score_a is None or score_b is None:
        return None
    return f"{max(score_a, score_b)}–{min(score_a, score_b)}"


def _extract_event_boxscore(
    event_id: str,
    team_id: str,
    date_str: str,
    comp: dict[str, Any],
    summary: dict[str, Any],
) -> Optional[dict[str, Any]]:
    """Extract team 3PM/3PA, opponent, result, and score from an ESPN game summary."""
    three_pm: Optional[int] = None
    three_pa: Optional[int] = None
    for tb in summary.get("boxscore", {}).get("teams", []) or []:
        if str(tb.get("team", {}).get("id")) == str(team_id):
            stats = {s.get("name"): s.get("displayValue") for s in tb.get("statistics", []) or []}
            raw_3pt = stats.get("threePointFieldGoalsMade-threePointFieldGoalsAttempted")
            three_pm, three_pa = _parse_made_att(raw_3pt)
            break

    if three_pm is None:
        return None

    opponent_name = ""
    team_score: Optional[int] = None
    opp_score: Optional[int] = None
    result: Optional[str] = None
    location = "Home"

    for c in comp.get("competitors", []) or []:
        cid = str(c.get("id") or c.get("team", {}).get("id") or "")
        sc_raw = c.get("score")
        sc_val: Optional[int] = None
        if isinstance(sc_raw, dict):
            sc_val = int(sc_raw["value"]) if sc_raw.get("value") is not None else None
        elif sc_raw is not None and str(sc_raw).isdigit():
            sc_val = int(str(sc_raw))

        if cid == str(team_id):
            team_score = sc_val
            if c.get("winner") is True:
                result = "W"
            elif c.get("winner") is False:
                result = "L"
            if comp.get("neutralSite"):
                location = "Neutral"
            elif c.get("homeAway") == "away":
                location = "Away"
            else:
                location = "Home"
        else:
            t_info = c.get("team", {}) or {}
            opponent_name = t_info.get("shortDisplayName") or t_info.get("location") or t_info.get("displayName") or "Opponent"
            opp_score = sc_val

    if result is None and team_score is not None and opp_score is not None:
        if team_score > opp_score:
            result = "W"
        elif team_score < opp_score:
            result = "L"

    return {
        "eventId": str(event_id),
        "date": date_str,
        "opponent": opponent_name,
        "location": location,
        "result": result,
        "score": _format_score_high_first(team_score, opp_score),
        "threePm": three_pm,
        "threePa": three_pa,
    }


def evaluate_team_streak(
    program: TrackedProgram,
    games_after_anchor: list[dict[str, Any]],
    next_game: Optional[dict[str, Any]] = None,
    conference_override: Optional[str] = None,
) -> dict[str, Any]:
    """Compute a program's live streak status from its anchor + post-anchor games."""
    ordered = sorted(
        [g for g in games_after_anchor if g.get("date", "") > program.anchor_date],
        key=lambda g: (g.get("date", ""), str(g.get("eventId", ""))),
    )

    active = True
    count = program.anchor_count
    snapped_at: Optional[int] = None
    snapped_date: Optional[str] = None
    snapped_opponent: Optional[str] = None
    snapped_line: Optional[str] = None
    last_zero_date = program.last_zero_date
    last_zero_note = program.last_zero_note
    close_calls: list[dict[str, Any]] = []

    for g in ordered:
        pm = g.get("threePm")
        pa = g.get("threePa")
        if pm is None:
            continue
        if pm >= 1:
            count += 1
            if pm <= 2:
                close_calls.append(
                    {
                        "date": g["date"],
                        "opponent": g["opponent"],
                        "threePm": pm,
                        "threePa": pa,
                        "result": g.get("result"),
                        "score": g.get("score"),
                    }
                )
        else:
            # Streak snapped!
            if active:
                snapped_at = count
                snapped_date = g["date"]
                snapped_opponent = g["opponent"]
                snapped_line = f"0–{pa}" if pa is not None else "0"
            active = False
            count = 0
            last_zero_date = g["date"]
            last_zero_note = f"vs. {g['opponent']} (0–{pa})" if pa is not None else f"vs. {g['opponent']}"

    latest = ordered[-1] if ordered else None
    as_of_date = latest["date"] if latest else program.anchor_date

    return {
        "school": program.school,
        "espnId": program.espn_id,
        "abbr": program.abbr,
        "conference": conference_override or program.conference,
        "isOakland": program.is_oakland,
        "active": active,
        "count": count,
        "anchorDate": program.anchor_date,
        "anchorCount": program.anchor_count,
        "gamesSinceAnchor": len(ordered),
        "asOfDate": as_of_date,
        "lastZeroDate": last_zero_date,
        "lastZeroNote": last_zero_note,
        "snappedAt": snapped_at,
        "snappedDate": snapped_date,
        "snappedOpponent": snapped_opponent,
        "snappedLine": snapped_line,
        "latestGame": latest,
        "nextGame": next_game,
        "closeCalls": close_calls,
        "recentGames": list(reversed(ordered[-10:])),
    }


def _sync_single_program(
    program: TrackedProgram,
    cached_events: dict[str, dict[str, Any]],
    today_et: str,
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """Fetch ESPN schedule and any uncached post-anchor box scores for one program."""
    season_years = _current_espn_season_years(program.anchor_date)
    new_event_cache: dict[str, dict[str, Any]] = {}
    games_after_anchor: list[dict[str, Any]] = []
    next_game: Optional[dict[str, Any]] = None
    conference_override: Optional[str] = None
    seen_event_ids: set[str] = set()

    for sy in season_years:
        url = ESPN_SCHEDULE_URL.format(team_id=program.espn_id, season_year=sy)
        sched = _fetch_json(url)
        standing = (sched.get("team") or {}).get("standingSummary") or ""
        if standing:
            conference_override = _clean_conference_name(standing, program.conference)

        for ev in sched.get("events", []) or []:
            ev_id = str(ev.get("id") or "")
            if not ev_id or ev_id in seen_event_ids:
                continue
            seen_event_ids.add(ev_id)

            # Skip preseason/exhibition games (seasonType == 1)
            season_type = ev.get("seasonType")
            if isinstance(season_type, dict):
                if str(season_type.get("type") or season_type.get("id") or "") == "1":
                    continue
            elif str(season_type or "") == "1":
                continue

            comps = ev.get("competitions") or []
            if not comps:
                continue
            comp = comps[0]
            status_type = (comp.get("status") or {}).get("type") or {}
            status_name = str(status_type.get("name") or "")
            completed = bool(status_type.get("completed"))

            date_str = _utc_iso_to_et_date(ev["date"])

            if completed and date_str > program.anchor_date:
                cache_key = f"{program.espn_id}:{ev_id}"
                box = cached_events.get(cache_key)
                if box is None:
                    summary = _fetch_json(ESPN_SUMMARY_URL.format(event_id=ev_id))
                    box = _extract_event_boxscore(ev_id, program.espn_id, date_str, comp, summary)
                    if box is not None:
                        new_event_cache[cache_key] = box
                if box is not None:
                    games_after_anchor.append(box)
            elif (
                not completed
                and date_str >= today_et
                and status_name not in ("STATUS_POSTPONED", "STATUS_CANCELED")
            ):
                # Find opponent for upcoming game
                opp_name = ""
                location = "Home"
                for c in comp.get("competitors", []) or []:
                    cid = str(c.get("id") or c.get("team", {}).get("id") or "")
                    if cid == str(program.espn_id):
                        if comp.get("neutralSite"):
                            location = "Neutral"
                        elif c.get("homeAway") == "away":
                            location = "Away"
                        else:
                            location = "Home"
                    else:
                        t_info = c.get("team", {}) or {}
                        opp_name = (
                            t_info.get("location")
                            or t_info.get("shortDisplayName")
                            or t_info.get("displayName")
                            or ev.get("shortName")
                            or "TBD"
                        )
                time_valid = bool(comp.get("timeValid", True))
                candidate = {
                    "eventId": ev_id,
                    "date": date_str,
                    "tipoffEt": _utc_iso_to_et_time(ev["date"], time_valid=time_valid),
                    "opponent": opp_name,
                    "location": location,
                }
                if next_game is None or candidate["date"] < next_game["date"]:
                    next_game = candidate

    team_entry = evaluate_team_streak(
        program=program,
        games_after_anchor=games_after_anchor,
        next_game=next_game,
        conference_override=conference_override,
    )
    return team_entry, new_event_cache


def sync_ncaa_streaks(
    cache_path: str = DEFAULT_NCAA_STREAKS_CACHE,
    workers: int = 6,
) -> dict[str, Any]:
    """Fetch live ESPN box scores for all tracked NCAA streak teams and save cache."""
    existing_cache: dict[str, Any] = {}
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                existing_cache = json.load(f)
        except (OSError, json.JSONDecodeError):
            existing_cache = {}

    cached_events: dict[str, dict[str, Any]] = dict(existing_cache.get("eventBoxscores") or {})
    existing_teams: dict[str, dict[str, Any]] = {
        t["school"]: t for t in existing_cache.get("teams", []) if isinstance(t, dict) and t.get("school")
    }
    today_et = _today_et_date()

    results: list[dict[str, Any]] = []
    errors: list[str] = []
    new_games: list[dict[str, Any]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        future_map = {
            pool.submit(_sync_single_program, prog, cached_events, today_et): prog
            for prog in NCAA_TRACKED_PROGRAMS
        }
        for fut in concurrent.futures.as_completed(future_map):
            prog = future_map[fut]
            try:
                entry, new_boxes = fut.result()
                cached_events.update(new_boxes)
                results.append(entry)
                for box in new_boxes.values():
                    pm = box.get("threePm")
                    new_games.append(
                        {
                            "school": prog.school,
                            "date": box.get("date") or "",
                            "opponent": box.get("opponent") or "",
                            "location": box.get("location") or "Home",
                            "result": box.get("result"),
                            "score": box.get("score"),
                            "threePm": pm,
                            "threePa": box.get("threePa"),
                            "streakCount": entry["count"],
                            "active": entry["active"],
                            "snapped": pm == 0,
                            "closeCall": pm is not None and 1 <= pm <= 2,
                        }
                    )
            except Exception as exc:
                logger.warning("Failed syncing NCAA streak for %s: %s", prog.school, exc)
                errors.append(f"{prog.school}: {exc}")
                if prog.school in existing_teams:
                    results.append(existing_teams[prog.school])
                else:
                    results.append(evaluate_team_streak(prog, []))

    new_games.sort(key=lambda g: (g["date"], g["school"]))

    payload = {
        "syncedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "sourceNote": NCAA_STREAK_SOURCE_NOTE,
        "errors": errors,
        "teams": sorted(results, key=lambda t: (-t["count"], t["school"])),
        "eventBoxscores": cached_events,
    }

    parent = os.path.dirname(cache_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    logger.info(
        "Synced %d NCAA active 3-point streak programs -> %s (%d new game(s), errors=%d)",
        len(results),
        cache_path,
        len(new_games),
        len(errors),
    )
    payload["newGames"] = new_games
    return payload


def load_ncaa_streaks_cache(cache_path: str = DEFAULT_NCAA_STREAKS_CACHE) -> dict[str, Any]:
    """Load cached NCAA streaks JSON, falling back cleanly to verified baselines offline."""
    if cache_path and os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get("teams"), list):
                return data
        except (OSError, json.JSONDecodeError):
            pass

    return {
        "syncedAt": None,
        "sourceNote": NCAA_STREAK_SOURCE_NOTE,
        "errors": [],
        "teams": [evaluate_team_streak(p, []) for p in NCAA_TRACKED_PROGRAMS],
        "eventBoxscores": {},
    }


def _ordinal(n: int) -> str:
    if 11 <= (n % 100) <= 13:
        return f"{n}th"
    return f"{n}{['th', 'st', 'nd', 'rd', 'th'][min(n % 10, 4)]}"


def build_ncaa_streaks_leaderboard(
    oakland_streak: dict[str, Any],
    cache_path: str = DEFAULT_NCAA_STREAKS_CACHE,
    oakland_recent_games: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    """Merge live Oakland streak with cached NCAA tracked programs and compute live rankings."""
    raw = load_ncaa_streaks_cache(cache_path)
    teams_by_school: dict[str, dict[str, Any]] = {}
    for t in raw.get("teams", []):
        if isinstance(t, dict) and t.get("school"):
            teams_by_school[t["school"]] = dict(t)

    # Ensure every configured program is present
    for prog in NCAA_TRACKED_PROGRAMS:
        if prog.school not in teams_by_school:
            teams_by_school[prog.school] = evaluate_team_streak(prog, [])

    # Sync Oakland entry directly from our authoritative Oakland CSV dataset
    oak_cached = teams_by_school.get("Oakland", {})
    oak_latest_game = None
    if oakland_streak.get("latestGameOpponent"):
        oak_latest_game = {
            "eventId": str(oakland_streak.get("latestGameId") or ""),
            "date": oakland_streak.get("asOfDate") or "",
            "opponent": oakland_streak.get("latestGameOpponent") or "",
            "location": oakland_streak.get("latestGameLocation") or "Home",
            "result": oakland_streak.get("latestGameResult"),
            "score": oakland_streak.get("latestGameScore"),
            "threePm": oakland_streak.get("latestGame3pm"),
            "threePa": oakland_streak.get("latestGame3pa"),
        }

    oak_recent = oakland_recent_games if oakland_recent_games is not None else (oak_cached.get("recentGames") or [])
    oak_close_calls = [
        {
            "date": g["date"],
            "opponent": g["opponent"],
            "threePm": g["threePm"],
            "threePa": g.get("threePa"),
            "result": g.get("result"),
            "score": g.get("score"),
        }
        for g in oak_recent
        if g.get("threePm") is not None and 1 <= g["threePm"] <= 2
    ]

    teams_by_school["Oakland"] = {
        "school": "Oakland",
        "espnId": "2473",
        "abbr": "OAK",
        "conference": oak_cached.get("conference") or "Horizon League",
        "isOakland": True,
        "active": bool(oakland_streak.get("active", True)),
        "count": int(oakland_streak.get("count", STREAK_ANCHOR_COUNT)),
        "anchorDate": oakland_streak.get("anchorDate") or STREAK_ANCHOR_DATE,
        "anchorCount": int(oakland_streak.get("anchorCount", STREAK_ANCHOR_COUNT)),
        "gamesSinceAnchor": int(oakland_streak.get("gamesSinceAnchor", 0)),
        "asOfDate": oakland_streak.get("asOfDate") or STREAK_ANCHOR_DATE,
        "lastZeroDate": oakland_streak.get("lastZeroDate") or STREAK_LAST_ZERO_DATE,
        "lastZeroNote": f"vs. {oakland_streak.get('lastZeroOpponent') or STREAK_LAST_ZERO_OPPONENT}",
        "snappedAt": None,
        "snappedDate": None if oakland_streak.get("active", True) else oakland_streak.get("lastZeroDate"),
        "snappedOpponent": None if oakland_streak.get("active", True) else oakland_streak.get("lastZeroOpponent"),
        "snappedLine": None,
        "latestGame": oak_latest_game or oak_cached.get("latestGame"),
        "nextGame": oak_cached.get("nextGame"),
        "closeCalls": oak_close_calls,
        "recentGames": oak_recent,
    }

    active_list = [t for t in teams_by_school.values() if t.get("active", True)]
    snapped_list = [t for t in teams_by_school.values() if not t.get("active", True)]

    active_list.sort(key=lambda t: (-int(t.get("count", 0)), t["school"]))
    snapped_list.sort(key=lambda t: (t.get("snappedDate") or "", -(t.get("snappedAt") or 0)), reverse=True)

    leader_count = active_list[0]["count"] if active_list else 0
    oak_count = teams_by_school["Oakland"]["count"]

    oakland_rank: Optional[int] = None
    for idx, t in enumerate(active_list, 1):
        t["rank"] = idx
        t["gapToLeader"] = leader_count - int(t["count"])
        t["deltaVsOakland"] = int(t["count"]) - oak_count
        if t.get("isOakland"):
            oakland_rank = idx

    # Build dynamic NCAA rank note for Oakland
    if oakland_rank is not None:
        ahead = [t["school"] for t in active_list[: oakland_rank - 1]]
        if not ahead:
            ncaa_rank_note = "1st among NCAA D-I (longest active streak)"
        elif len(ahead) == 1:
            ncaa_rank_note = f"2nd among NCAA D-I (behind {ahead[0]})"
        elif len(ahead) <= 4:
            ahead_str = ", ".join(ahead[:-1]) + f", and {ahead[-1]}"
            ncaa_rank_note = f"{_ordinal(oakland_rank)} among NCAA D-I (behind {ahead_str})"
        else:
            ncaa_rank_note = f"{_ordinal(oakland_rank)} among NCAA D-I active streaks"
    else:
        ncaa_rank_note = "Streak recently snapped"

    # Collect recent tracked games across all teams (newest first)
    recent_feed: list[dict[str, Any]] = []
    for t in list(active_list) + list(snapped_list):
        for g in t.get("recentGames") or []:
            recent_feed.append(
                {
                    "school": t["school"],
                    "abbr": t["abbr"],
                    "isOakland": bool(t.get("isOakland")),
                    "date": g["date"],
                    "opponent": g["opponent"],
                    "location": g.get("location") or "Home",
                    "result": g.get("result"),
                    "score": g.get("score"),
                    "threePm": g.get("threePm"),
                    "threePa": g.get("threePa"),
                    "snapped": g.get("threePm") == 0,
                    "closeCall": g.get("threePm") is not None and 1 <= g["threePm"] <= 2,
                }
            )
    recent_feed.sort(key=lambda item: (item["date"], item["school"]), reverse=True)

    return {
        "syncedAt": raw.get("syncedAt"),
        "sourceNote": raw.get("sourceNote") or NCAA_STREAK_SOURCE_NOTE,
        "oaklandRank": oakland_rank,
        "oaklandNextGame": oak_cached.get("nextGame"),
        "ncaaRankNote": ncaa_rank_note,
        "trackedCount": len(teams_by_school),
        "top10": active_list[:10],
        "activeTeams": active_list,
        "snappedTeams": snapped_list,
        "recentGames": recent_feed[:30],
    }
