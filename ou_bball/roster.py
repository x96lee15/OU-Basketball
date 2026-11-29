"""Sync and load Oakland University's current Men's Basketball roster."""

from __future__ import annotations

import datetime
import json
import logging
import os
import re
import urllib.request
from typing import Any, Optional

from ou_bball.config import DEFAULT_ROSTER_CACHE, LATEST_SEASON_START, USER_AGENT
from ou_bball.normalize import normalize_player_name

logger = logging.getLogger(__name__)

ESPN_OAKLAND_ROSTER_URL = (
    "https://site.api.espn.com/apis/site/v2/sports/basketball/"
    "mens-college-basketball/teams/2473/roster"
)
OU_ROSTER_URL = "https://goldengrizzlies.com/sports/mens-basketball/roster"

CLASS_YEAR_LABELS = {
    "FR": "Fr.",
    "SO": "So.",
    "JR": "Jr.",
    "SR": "Sr.",
    "GR": "Gr.",
}


def current_season_label() -> str:
    return f"{LATEST_SEASON_START}-{str(LATEST_SEASON_START + 1)[-2:]}"


def canonical_roster_key(name: Optional[str]) -> str:
    """Return a punctuation-insensitive lookup key for matching player names."""
    norm = normalize_player_name(name)
    return re.sub(r"[^a-z0-9]+", " ", norm.lower()).strip()


def _fetch_espn_oakland_roster() -> list[dict[str, Any]]:
    req = urllib.request.Request(ESPN_OAKLAND_ROSTER_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    players: list[dict[str, Any]] = []
    for athlete in data.get("athletes") or []:
        raw_name = athlete.get("fullName") or athlete.get("displayName") or ""
        name = normalize_player_name(raw_name)
        if not name:
            continue
        pos = ((athlete.get("position") or {}).get("abbreviation") or "").strip() or None
        exp_raw = ((athlete.get("experience") or {}).get("abbreviation") or "").strip().upper()
        class_year = CLASS_YEAR_LABELS.get(exp_raw, exp_raw or None)
        jersey = str(athlete.get("jersey") or "").strip() or None
        players.append(
            {
                "name": name,
                "jersey": jersey,
                "position": pos,
                "classYear": class_year,
            }
        )
    players.sort(key=lambda p: (int(p["jersey"]) if p["jersey"] and p["jersey"].isdigit() else 999, p["name"]))
    return players


def _fetch_ou_site_roster_fallback() -> list[dict[str, Any]]:
    req = urllib.request.Request(OU_ROSTER_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=20) as resp:
        html = resp.read().decode("utf-8", "ignore")

    slugs = sorted(set(re.findall(r"/sports/mens-basketball/roster/([a-z0-9-]+)/\d+", html)))
    players: list[dict[str, Any]] = []
    for slug in slugs:
        name = normalize_player_name(" ".join(w.capitalize() for w in slug.strip("-").split("-") if w))
        if name:
            players.append({"name": name, "jersey": None, "position": None, "classYear": None})
    return players


def sync_current_roster(
    cache_path: str = DEFAULT_ROSTER_CACHE,
    season: Optional[str] = None,
) -> dict[str, Any]:
    """Fetch Oakland's current roster from ESPN (with goldengrizzlies.com fallback) and cache it."""
    season_str = season or current_season_label()
    source = "ESPN / goldengrizzlies.com"
    try:
        players = _fetch_espn_oakland_roster()
    except Exception as exc:
        logger.warning("ESPN roster fetch failed (%s); falling back to goldengrizzlies.com", exc)
        players = _fetch_ou_site_roster_fallback()
        source = "goldengrizzlies.com"

    payload = {
        "season": season_str,
        "syncedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "source": source,
        "players": players,
    }

    parent = os.path.dirname(cache_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    logger.info("Synced %d current Oakland roster players (%s) -> %s", len(players), season_str, cache_path)
    return payload


def load_current_roster(
    cache_path: str = DEFAULT_ROSTER_CACHE,
    rows: Optional[list[dict[str, str]]] = None,
) -> dict[str, Any]:
    """Load cached current roster, falling back to latest-season players from rows offline."""
    if cache_path and os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get("players"), list):
                return data
        except (OSError, json.JSONDecodeError):
            pass

    season_str = current_season_label()
    fallback_names: set[str] = set()
    if rows:
        latest_season = max((r.get("Season", "") for r in rows if r.get("Season")), default=season_str)
        season_str = latest_season
        for r in rows:
            if r.get("Season") == latest_season and r.get("First_3Pt_Player"):
                fallback_names.add(normalize_player_name(r["First_3Pt_Player"]))

    return {
        "season": season_str,
        "syncedAt": None,
        "source": "Derived from latest season game logs",
        "players": [
            {"name": n, "jersey": None, "position": None, "classYear": None}
            for n in sorted(fallback_names)
        ],
    }


def build_roster_lookup(roster: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Build canonical-key -> roster player entry lookup dict."""
    lookup: dict[str, dict[str, Any]] = {}
    for p in roster.get("players") or []:
        if isinstance(p, dict) and p.get("name"):
            lookup[canonical_roster_key(p["name"])] = p
    return lookup
