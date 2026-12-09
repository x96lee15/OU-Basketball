"""Compact gzipped archive of completed historical seasons (2008-09..2025-26).

Used so CI/GitHub Actions can rebuild the complete multi-season dataset and
per-game 3-point shot logs in under a second without committing the ~50 MB raw
build/ directory or re-scraping 18 completed past seasons on every run.
"""

from __future__ import annotations

import glob
import gzip
import json
import os
import re
from typing import Any

from ou_bball.config import DEFAULT_BUILD_DIR, DEFAULT_HISTORICAL_ARCHIVE
from ou_bball.pbp_analytics import enrich_3pt_plays


def _compact_game_record(game: dict[str, Any]) -> dict[str, Any]:
    """Keep all game metadata and enriched 3-point play-by-play events."""
    compact = dict(game)
    plays = game.get("plays") or []
    # Preserve explicit pbp_available before stripping non-3pt plays
    compact["pbp_available"] = bool(game.get("pbp_available", len(plays) >= 10))
    compact["plays"] = enrich_3pt_plays(game)
    return compact


def pack_historical_archive(
    build_dir: str = DEFAULT_BUILD_DIR,
    archive_path: str = DEFAULT_HISTORICAL_ARCHIVE,
    before_season: str = "2026-27",
) -> tuple[str, int, int]:
    """Pack completed seasons (< before_season) from build_dir into a compact .json.gz archive.

    Returns (archive_path, games_packed, bytes_written).
    """
    entries: list[dict[str, Any]] = []
    json_files = sorted(glob.glob(os.path.join(build_dir, "**", "*.json"), recursive=True))

    for filepath in json_files:
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, json.JSONDecodeError):
            continue

        if not isinstance(data, dict):
            continue
        if not data.get("game_date") and not data.get("plays"):
            continue

        season = str(data.get("season") or "")
        if not season or season >= before_season:
            continue

        game_date = str(data.get("game_date") or "")
        if bool(data.get("is_exhibition")) or bool(re.match(r"^\d{4}-10-", game_date)):
            continue

        rel_path = os.path.relpath(filepath, build_dir).replace("\\", "/")
        entries.append(
            {
                "relPath": rel_path,
                "game": _compact_game_record(data),
            }
        )

    parent = os.path.dirname(archive_path)
    if parent:
        os.makedirs(parent, exist_ok=True)

    payload = {
        "schemaVersion": 1,
        "beforeSeason": before_season,
        "gameCount": len(entries),
        "entries": entries,
    }
    raw_bytes = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    with open(archive_path, "wb") as raw_f:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw_f, compresslevel=9, mtime=0) as gz:
            gz.write(raw_bytes)

    return archive_path, len(entries), os.path.getsize(archive_path)


def unpack_historical_archive(
    archive_path: str = DEFAULT_HISTORICAL_ARCHIVE,
    build_dir: str = DEFAULT_BUILD_DIR,
    overwrite: bool = False,
) -> tuple[int, int]:
    """Unpack compact historical game JSONs into build_dir.

    Returns (written_count, skipped_existing_count).
    """
    if not os.path.exists(archive_path):
        raise FileNotFoundError(f"Historical archive not found: {archive_path}")

    with gzip.open(archive_path, "rb") as gz:
        payload = json.loads(gz.read().decode("utf-8"))

    written = 0
    skipped = 0
    for item in payload.get("entries") or []:
        rel_path = str(item.get("relPath") or "").lstrip("/\\")
        game = item.get("game")
        if not rel_path or not isinstance(game, dict):
            continue
        # Prevent path traversal
        norm_rel = os.path.normpath(rel_path)
        if norm_rel.startswith(".."):
            continue
        dest = os.path.join(build_dir, norm_rel)
        if os.path.exists(dest) and not overwrite:
            skipped += 1
            continue
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8") as f:
            json.dump(game, f, separators=(",", ":"), ensure_ascii=False)
        written += 1

    return written, skipped
