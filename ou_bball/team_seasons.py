"""Official historical team season 3-point statistics (1999-00 through present).

Combines verified, immutable official Division I team season totals
(data/official_team_seasons.json, sourced from Sports-Reference CBB and
cross-checked against Oakland's Official Men's Basketball Record Book)
with live game-by-game calculations from oakland_complete_3pt_stats.csv.
"""

from __future__ import annotations

import collections
import json
import os
from typing import Any, Optional

from ou_bball.config import DEFAULT_RECORDBOOK_SEASONS_JSON, DEFAULT_TEAM_SEASONS_JSON


def load_official_team_seasons(path: str = DEFAULT_TEAM_SEASONS_JSON) -> dict[str, Any]:
    """Load the versioned official historical team season stats JSON if present."""
    if not path or not os.path.exists(path):
        return {"diSeasons": [], "d2Milestones": [], "sourceNote": ""}
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_recordbook_seasons(path: str = DEFAULT_RECORDBOOK_SEASONS_JSON) -> dict[str, Any]:
    """Load official 1967-68 through 2003-04 Record Book seasons & schedules if present."""
    if not path or not os.path.exists(path):
        return {"seasonCount": 0, "totalGames": 0, "seasons": [], "sourceNote": ""}
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def build_team_seasons_payload(
    rows: list[dict[str, str]],
    official_path: str = DEFAULT_TEAM_SEASONS_JSON,
) -> dict[str, Any]:
    """Merge official historical D-I team season stats with live game-log aggregates.

    - Completed D-I seasons (1999-00 through 2025-26) use official full-season
      totals (including 3PA rate, conference, postseason, and NCAA national ranks)
      enriched with game-log metrics (high/low 3PM, median time to 1st 3PT, top
      first-3 shooter) wherever game logs exist (2004-05 onward).
    - The active season (e.g., 2026-27) and any season not yet finalized in
      official_team_seasons.json are computed live from the scraped game log so
      they automatically update after every Oakland game.
    """
    official_data = load_official_team_seasons(official_path)
    official_by_season: dict[str, dict[str, Any]] = {
        s["season"]: dict(s) for s in official_data.get("diSeasons", []) if s.get("season")
    }

    # Aggregate game-log metrics by season from CSV rows
    by_season: dict[str, list[dict[str, str]]] = collections.defaultdict(list)
    for r in rows:
        season = (r.get("Season") or "").strip()
        if season:
            by_season[season].append(r)

    def _int(val: Any) -> Optional[int]:
        s = str(val or "").strip()
        return int(s) if s.lstrip("-").isdigit() else None

    gamelog_agg: dict[str, dict[str, Any]] = {}
    for season, slist in by_season.items():
        wins = sum(1 for r in slist if r.get("Result") == "W")
        losses = sum(1 for r in slist if r.get("Result") == "L")

        oak_3pm_vals = [_int(r.get("Oakland_3PM")) for r in slist]
        oak_3pm_valid = [v for v in oak_3pm_vals if v is not None]
        oak_3pa_valid = [v for v in (_int(r.get("Oakland_3PA")) for r in slist) if v is not None]

        opp_pairs = [
            (_int(r.get("Opponent_3PM")), _int(r.get("Opponent_3PA")))
            for r in slist
        ]
        opp_valid = [(m, a) for m, a in opp_pairs if m is not None and a is not None]

        total_3pm = sum(oak_3pm_valid)
        total_3pa = sum(oak_3pa_valid)
        gp_3 = len(oak_3pm_valid)

        opp_3pm = sum(m for m, _ in opp_valid) if opp_valid else None
        opp_3pa = sum(a for _, a in opp_valid) if opp_valid else None

        elapsed_secs = sorted(
            v
            for r in slist
            if r.get("PBP_Available") == "True"
            and (v := _int(r.get("First_3Pt_Elapsed_Sec"))) is not None
        )
        median_first3 = elapsed_secs[len(elapsed_secs) // 2] if elapsed_secs else None

        first3_counts: dict[str, int] = collections.Counter()
        for r in slist:
            p = (r.get("First_3Pt_Player") or "").strip()
            if p:
                first3_counts[p] += 1
        top_player = "—"
        top_count = 0
        for p, c in first3_counts.items():
            if c > top_count or (c == top_count and p < top_player):
                top_player = p
                top_count = c

        gamelog_agg[season] = {
            "gameLogGames": len(slist),
            "pbpGames": len(elapsed_secs),
            "wins": wins,
            "losses": losses,
            "total3pm": total_3pm,
            "total3pa": total_3pa,
            "pct3p": round(total_3pm / total_3pa, 4) if total_3pa > 0 else 0.0,
            "avg3pm": round(total_3pm / gp_3, 2) if gp_3 > 0 else 0.0,
            "avg3pa": round(total_3pa / gp_3, 2) if gp_3 > 0 else 0.0,
            "opp3pm": opp_3pm,
            "opp3pa": opp_3pa,
            "oppPct3p": round(opp_3pm / opp_3pa, 4) if (opp_3pm is not None and opp_3pa) else None,
            "max3pm": max(oak_3pm_valid) if oak_3pm_valid else None,
            "min3pm": min(oak_3pm_valid) if oak_3pm_valid else None,
            "medianFirst3Sec": median_first3,
            "topFirst3Player": top_player,
            "topFirst3Count": top_count,
        }

    all_season_keys = sorted(set(official_by_season.keys()) | set(gamelog_agg.keys()), reverse=True)
    merged: list[dict[str, Any]] = []

    for season in all_season_keys:
        off = official_by_season.get(season)
        gl = gamelog_agg.get(season)

        if off:
            # Official completed D-I season, enriched with game-log detail where available
            opp_3pm = off.get("opp3pm")
            opp_3pa = off.get("opp3pa")
            opp_pct = off.get("oppPct3p")
            # Fill Opponent 3PT from game log if official source lacked it and game log covers full season
            if opp_3pm is None and gl and gl["opp3pm"] is not None and gl["gameLogGames"] >= (off.get("games") or 0) - 2:
                opp_3pm = gl["opp3pm"]
                opp_3pa = gl["opp3pa"]
                opp_pct = gl["oppPct3p"]

            item = {
                "season": season,
                "division": off.get("division", "D-I"),
                "conference": off.get("conference", ""),
                "postseason": off.get("postseason", ""),
                "games": off.get("games", 0),
                "wins": off.get("wins", 0),
                "losses": off.get("losses", 0),
                "confWins": off.get("confWins"),
                "confLosses": off.get("confLosses"),
                "total3pm": off.get("total3pm", 0),
                "total3pa": off.get("total3pa", 0),
                "pct3p": off.get("pct3p", 0.0),
                "avg3pm": off.get("avg3pm", 0.0),
                "avg3pa": off.get("avg3pa", 0.0),
                "fgm": off.get("fgm"),
                "fga": off.get("fga"),
                "threePtAttemptRate": off.get("threePtAttemptRate"),
                "ppg": off.get("ppg"),
                "opp3pm": opp_3pm,
                "opp3pa": opp_3pa,
                "oppPct3p": opp_pct,
                "ncaaRank3pmPerGame": off.get("ncaaRank3pmPerGame"),
                "ncaaRank3paPerGame": off.get("ncaaRank3paPerGame"),
                "ncaaRank3pPct": off.get("ncaaRank3pPct"),
                "hasGameLog": gl is not None and gl["gameLogGames"] > 0,
                "gameLogGames": gl["gameLogGames"] if gl else 0,
                "pbpGames": gl["pbpGames"] if gl else 0,
                "max3pm": gl["max3pm"] if gl else None,
                "min3pm": gl["min3pm"] if gl else None,
                "medianFirst3Sec": gl["medianFirst3Sec"] if gl else None,
                "topFirst3Player": gl["topFirst3Player"] if gl else "—",
                "topFirst3Count": gl["topFirst3Count"] if gl else 0,
                "isLiveSeason": False,
                "source": off.get("source", "official"),
            }
            merged.append(item)
        elif gl:
            # Active / live season (e.g., 2026-27) computed directly from game log
            item = {
                "season": season,
                "division": "D-I",
                "conference": "Horizon",
                "postseason": "",
                "games": gl["gameLogGames"],
                "wins": gl["wins"],
                "losses": gl["losses"],
                "confWins": None,
                "confLosses": None,
                "total3pm": gl["total3pm"],
                "total3pa": gl["total3pa"],
                "pct3p": gl["pct3p"],
                "avg3pm": gl["avg3pm"],
                "avg3pa": gl["avg3pa"],
                "fgm": None,
                "fga": None,
                "threePtAttemptRate": None,
                "ppg": None,
                "opp3pm": gl["opp3pm"],
                "opp3pa": gl["opp3pa"],
                "oppPct3p": gl["oppPct3p"],
                "ncaaRank3pmPerGame": None,
                "ncaaRank3paPerGame": None,
                "ncaaRank3pPct": None,
                "hasGameLog": True,
                "gameLogGames": gl["gameLogGames"],
                "pbpGames": gl["pbpGames"],
                "max3pm": gl["max3pm"],
                "min3pm": gl["min3pm"],
                "medianFirst3Sec": gl["medianFirst3Sec"],
                "topFirst3Player": gl["topFirst3Player"],
                "topFirst3Count": gl["topFirst3Count"],
                "isLiveSeason": True,
                "source": "live-gamelog",
            }
            merged.append(item)

    # D-I Era aggregate totals
    total_games = sum(s["games"] for s in merged)
    total_wins = sum(s["wins"] for s in merged)
    total_losses = sum(s["losses"] for s in merged)
    total_3pm = sum(s["total3pm"] for s in merged)
    total_3pa = sum(s["total3pa"] for s in merged)

    return {
        "eraLabel": f"{merged[-1]['season']} to {merged[0]['season']}" if merged else "",
        "seasonCount": len(merged),
        "totals": {
            "games": total_games,
            "wins": total_wins,
            "losses": total_losses,
            "total3pm": total_3pm,
            "total3pa": total_3pa,
            "pct3p": round(total_3pm / total_3pa, 4) if total_3pa > 0 else 0.0,
            "avg3pm": round(total_3pm / total_games, 2) if total_games > 0 else 0.0,
            "avg3pa": round(total_3pa / total_games, 2) if total_games > 0 else 0.0,
        },
        "seasons": merged,
        "d2Milestones": official_data.get("d2Milestones", []),
        "sourceNote": official_data.get("sourceNote", ""),
    }
