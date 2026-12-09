"""CLI entry point for the Oakland University Men's Basketball 3-point stats pipeline.

Usage:
    python main.py run                      # Scrape missing/new games, regenerate CSV + reports
    python main.py scrape --seasons 2026-27 # Scrape specific season(s)
    python main.py analyze                  # Regenerate CSV + reports from cached JSONs in build/
    python main.py report                   # Regenerate Markdown + HTML reports from existing CSV
"""

from __future__ import annotations

import argparse
import logging
import sys

from ou_bball.analyzer import analyze_build_dir
from ou_bball.archive import pack_historical_archive, unpack_historical_archive
from ou_bball.config import (
    DEFAULT_BUILD_DIR,
    DEFAULT_HISTORICAL_ARCHIVE,
    DEFAULT_NCAA_STREAKS_CACHE,
    DEFAULT_OUTPUT_CSV,
    DEFAULT_REPORT_DIR,
    DEFAULT_ROSTER_CACHE,
    build_season_list,
)
from ou_bball.espn_backfill import ESPN_BACKFILL_SEASONS, backfill_espn_seasons
from ou_bball.ncaa_streaks import sync_ncaa_streaks
from ou_bball.report import generate_reports
from ou_bball.roster import sync_current_roster
from ou_bball.scraper import scrape_all_seasons


def _print_ncaa_new_games(ncaa_res: dict) -> None:
    """Print newly synced games across the tracked NCAA Top 10/12 streak programs."""
    new_games = ncaa_res.get("newGames") or []
    print(
        f"NCAA Top Streaks synced: {len(ncaa_res['teams'])} programs checked, "
        f"{len(new_games)} new game(s) added (errors={len(ncaa_res.get('errors', []))})."
    )
    if not new_games:
        return
    print("  New Top 10 / Tracked Streak Games:")
    for g in new_games:
        prep = "at" if g.get("location") == "Away" else "vs."
        score = (g.get("score") or "").replace("\u2013", "-")
        res = f"{g['result']} {score}".strip() if g.get("result") else score
        three_str = f"{g['threePm']}-{g.get('threePa', '?')} 3PT"
        if g.get("snapped"):
            tag = "STREAK SNAPPED!"
        elif g.get("closeCall"):
            tag = "CLOSE CALL"
        else:
            tag = "EXTENDED"
        print(
            f"    + {g['date']}  {g['school']:20s}  {prep} {g['opponent']:20s}  "
            f"{res:10s}  {three_str:10s}  -> {g['streakCount']:,} [{tag}]"
        )


def _configure_logging(verbose: bool) -> None:
    level = logging.DEBUG if verbose else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s [%(levelname)s] %(message)s",
        datefmt="%H:%M:%S",
    )


def _add_scrape_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--seasons",
        nargs="+",
        default=None,
        help="Season(s) to scrape, e.g. 2025-26 2026-27 (defaults to all available seasons 2008-09..2026-27).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-fetch and overwrite existing cached JSON files.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=4,
        help="Number of concurrent HTTP workers per season (default: 4).",
    )
    parser.add_argument(
        "--include-exhibitions",
        action="store_true",
        help="Include exhibition games instead of excluding them.",
    )


def _add_analyze_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--output",
        default=DEFAULT_OUTPUT_CSV,
        help=f"Output CSV file path (default: {DEFAULT_OUTPUT_CSV}).",
    )
    parser.add_argument(
        "--report-dir",
        default=DEFAULT_REPORT_DIR,
        help=f"Output directory for generated reports (default: {DEFAULT_REPORT_DIR}).",
    )
    parser.add_argument(
        "--no-reports",
        action="store_true",
        help="Skip generating Markdown and HTML reports.",
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="main.py",
        description="Oakland University Men's Basketball 3-Point Statistics Pipeline",
    )
    parser.add_argument(
        "--build-dir",
        default=DEFAULT_BUILD_DIR,
        help=f"Directory for cached game JSON logs (default: {DEFAULT_BUILD_DIR}).",
    )
    parser.add_argument(
        "-v", "--verbose",
        action="store_true",
        help="Enable verbose debug logging.",
    )

    subparsers = parser.add_subparsers(dest="command", required=True)

    p_scrape = subparsers.add_parser("scrape", help="Scrape schedules and game logs into build/.")
    _add_scrape_args(p_scrape)

    p_analyze = subparsers.add_parser("analyze", help="Analyze cached game logs, export CSV, and generate reports.")
    _add_analyze_args(p_analyze)
    p_analyze.add_argument(
        "--include-exhibitions",
        action="store_true",
        help="Include exhibition games in the output CSV.",
    )

    p_report = subparsers.add_parser("report", help="Generate Markdown and HTML reports from an existing CSV.")
    p_report.add_argument(
        "--csv",
        default=DEFAULT_OUTPUT_CSV,
        help=f"Input CSV file path (default: {DEFAULT_OUTPUT_CSV}).",
    )
    p_report.add_argument(
        "--report-dir",
        default=DEFAULT_REPORT_DIR,
        help=f"Output directory for generated reports (default: {DEFAULT_REPORT_DIR}).",
    )

    p_run = subparsers.add_parser("run", help="Run full pipeline: scrape, sync NCAA streaks, analyze, and generate reports.")
    _add_scrape_args(p_run)
    _add_analyze_args(p_run)
    p_run.add_argument(
        "--skip-ncaa-streaks",
        action="store_true",
        help="Skip fetching live ESPN box scores for other NCAA top-streak programs.",
    )

    p_streaks = subparsers.add_parser(
        "streaks",
        help="Sync live NCAA Division I top active 3-point streaks (ESPN) and refresh reports.",
    )
    p_streaks.add_argument(
        "--csv",
        default=DEFAULT_OUTPUT_CSV,
        help=f"Input CSV file path (default: {DEFAULT_OUTPUT_CSV}).",
    )
    p_streaks.add_argument(
        "--report-dir",
        default=DEFAULT_REPORT_DIR,
        help=f"Output directory for generated reports (default: {DEFAULT_REPORT_DIR}).",
    )
    p_streaks.add_argument(
        "--no-reports",
        action="store_true",
        help="Only update build/ncaa_streaks.json without regenerating reports.",
    )

    p_roster = subparsers.add_parser(
        "roster",
        help="Sync Oakland's current Men's Basketball roster and refresh reports.",
    )
    p_roster.add_argument(
        "--csv",
        default=DEFAULT_OUTPUT_CSV,
        help=f"Input CSV file path (default: {DEFAULT_OUTPUT_CSV}).",
    )
    p_roster.add_argument(
        "--report-dir",
        default=DEFAULT_REPORT_DIR,
        help=f"Output directory for generated reports (default: {DEFAULT_REPORT_DIR}).",
    )
    p_roster.add_argument(
        "--no-reports",
        action="store_true",
        help="Only update build/current_roster.json without regenerating reports.",
    )

    p_pack = subparsers.add_parser(
        "pack-archive",
        help="Create compact gzipped archive of completed historical seasons for CI/GitHub Actions.",
    )
    p_pack.add_argument(
        "--archive",
        default=DEFAULT_HISTORICAL_ARCHIVE,
        help=f"Output archive path (default: {DEFAULT_HISTORICAL_ARCHIVE}).",
    )
    p_pack.add_argument(
        "--before-season",
        default="2026-27",
        help="Include all completed seasons strictly before this season (default: 2026-27).",
    )

    p_unpack = subparsers.add_parser(
        "unpack-archive",
        help="Unpack historical seasons archive into build/ (never overwrites existing files unless --force).",
    )
    p_unpack.add_argument(
        "--archive",
        default=DEFAULT_HISTORICAL_ARCHIVE,
        help=f"Input archive path (default: {DEFAULT_HISTORICAL_ARCHIVE}).",
    )
    p_unpack.add_argument(
        "--force",
        action="store_true",
        help="Overwrite existing files in build/.",
    )

    p_espn = subparsers.add_parser(
        "backfill-espn",
        help="Backfill historical 2004-05..2007-08 Oakland box scores & PBP from ESPN into build/.",
    )
    p_espn.add_argument(
        "--seasons",
        nargs="+",
        default=list(ESPN_BACKFILL_SEASONS),
        help="Historical seasons to backfill from ESPN (default: 2004-05 2005-06 2006-07 2007-08).",
    )
    p_espn.add_argument("--force", action="store_true", help="Re-fetch cached ESPN games.")
    p_espn.add_argument("--workers", type=int, default=6, help="Concurrent HTTP workers (default: 6).")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    _configure_logging(args.verbose)

    if args.command in ("scrape", "run"):
        seasons = args.seasons or build_season_list()
        summaries = scrape_all_seasons(
            seasons=seasons,
            build_dir=args.build_dir,
            force=args.force,
            skip_exhibitions=not args.include_exhibitions,
            workers=args.workers,
        )
        total_ok = sum(s.scraped_ok for s in summaries)
        total_cached = sum(s.cached_skipped for s in summaries)
        total_exh = sum(s.exhibitions_skipped for s in summaries)
        total_failed = sum(s.parse_failed for s in summaries)
        print(
            f"\nScrape complete across {len(summaries)} season(s): "
            f"{total_ok} scraped, {total_cached} cached, {total_exh} exhibitions skipped, {total_failed} parse failures."
        )
        if not getattr(args, "skip_ncaa_streaks", False):
            try:
                ncaa_res = sync_ncaa_streaks(cache_path=DEFAULT_NCAA_STREAKS_CACHE)
                _print_ncaa_new_games(ncaa_res)
            except Exception as exc:
                logging.getLogger(__name__).warning("Skipping NCAA streaks sync due to error: %s", exc)
        try:
            roster_res = sync_current_roster(cache_path=DEFAULT_ROSTER_CACHE)
            print(f"Current OU roster synced ({roster_res['season']}): {len(roster_res['players'])} players.")
        except Exception as exc:
            logging.getLogger(__name__).warning("Skipping current roster sync due to error: %s", exc)

    if args.command in ("analyze", "run"):
        report = analyze_build_dir(
            build_dir=args.build_dir,
            output_csv=args.output,
            include_exhibitions=args.include_exhibitions,
        )
        print(
            f"\nAnalysis complete -> {report.output_csv}\n"
            f"  Games exported:      {report.regular_games_exported}\n"
            f"  With play-by-play:   {report.pbp_available_games}\n"
            f"  Box-score only:      {report.boxscore_only_games}\n"
            f"  Exhibitions skipped: {report.exhibitions_excluded}\n"
            f"  0-3PM games:         {len(report.zero_3pm_games)}\n"
            f"  PBP/Box mismatches:  {len(report.pbp_boxscore_mismatches)}"
        )
        if report.zero_3pm_games:
            print("  Zero-3PM games:")
            for item in report.zero_3pm_games:
                print(f"    - {item}")
        if report.pbp_boxscore_mismatches:
            print("  PBP vs Box Score mismatches (first 15):")
            for item in report.pbp_boxscore_mismatches[:15]:
                print(f"    - {item}")

        if not args.no_reports:
            generated = generate_reports(
                csv_path=args.output,
                report_dir=args.report_dir,
                build_dir=args.build_dir,
            )
            print(
                f"\nReports generated:\n"
                f"  Markdown: {generated.markdown_path}\n"
                f"  HTML:     {generated.html_path}\n"
                f"  Web JSON: {generated.web_json_path}"
            )

    if args.command == "report":
        generated = generate_reports(
            csv_path=args.csv,
            report_dir=args.report_dir,
            build_dir=args.build_dir,
        )
        print(
            f"\nReports generated ({generated.total_games} games, {generated.pbp_games} with PBP):\n"
            f"  Markdown: {generated.markdown_path}\n"
            f"  HTML:     {generated.html_path}\n"
            f"  Web JSON: {generated.web_json_path}"
        )

    if args.command == "streaks":
        ncaa_res = sync_ncaa_streaks(cache_path=DEFAULT_NCAA_STREAKS_CACHE)
        _print_ncaa_new_games(ncaa_res)
        print(f"\nCurrent NCAA D-I active 3-point streak leaderboard ({len(ncaa_res['teams'])} tracked):")
        for idx, t in enumerate(ncaa_res["teams"], 1):
            status = "ACTIVE" if t["active"] else f"SNAPPED ({t['snappedDate']})"
            lg = t.get("latestGame")
            lg_str = f"last: {lg['date']} vs {lg['opponent']} ({lg['threePm']}-{lg.get('threePa', '?')})" if lg else f"anchor: {t['asOfDate']}"
            print(f"  {idx:2d}. {t['school']:22s} {t['count']:,}  [{status}]  {lg_str}")
        if not args.no_reports:
            generated = generate_reports(
                csv_path=args.csv,
                report_dir=args.report_dir,
                build_dir=args.build_dir,
            )
            print(
                f"\nReports refreshed:\n"
                f"  Markdown: {generated.markdown_path}\n"
                f"  HTML:     {generated.html_path}\n"
                f"  Web JSON: {generated.web_json_path}"
            )

    if args.command == "roster":
        roster_res = sync_current_roster(cache_path=DEFAULT_ROSTER_CACHE)
        print(f"\nSynced {len(roster_res['players'])} current OU roster players ({roster_res['season']}):")
        for p in roster_res["players"]:
            jersey = f"#{p['jersey']}" if p.get("jersey") else ""
            meta = " · ".join(x for x in [jersey, p.get("position") or "", p.get("classYear") or ""] if x)
            print(f"  {p['name']:24s} {meta}")
        if not args.no_reports:
            generated = generate_reports(
                csv_path=args.csv,
                report_dir=args.report_dir,
                build_dir=args.build_dir,
            )
            print(
                f"\nReports refreshed:\n"
                f"  Markdown: {generated.markdown_path}\n"
                f"  HTML:     {generated.html_path}\n"
                f"  Web JSON: {generated.web_json_path}"
            )

    if args.command == "pack-archive":
        path, count, size_bytes = pack_historical_archive(
            build_dir=args.build_dir,
            archive_path=args.archive,
            before_season=args.before_season,
        )
        print(f"Packed {count} historical games (< {args.before_season}) -> {path} ({size_bytes / 1024:.1f} KB)")

    if args.command == "unpack-archive":
        written, skipped = unpack_historical_archive(
            archive_path=args.archive,
            build_dir=args.build_dir,
            overwrite=args.force,
        )
        print(f"Unpacked {written} historical games into {args.build_dir}/ ({skipped} existing files kept).")

    if args.command == "backfill-espn":
        summaries = backfill_espn_seasons(
            seasons=tuple(args.seasons),
            build_dir=args.build_dir,
            force=args.force,
            workers=args.workers,
        )
        tot_f = sum(s.fetched for s in summaries)
        tot_c = sum(s.cached for s in summaries)
        tot_p = sum(s.pbp_games for s in summaries)
        tot_b = sum(s.boxscore_only for s in summaries)
        tot_fail = sum(s.failed for s in summaries)
        print(
            f"\nESPN backfill complete across {len(summaries)} season(s): "
            f"{tot_f} fetched ({tot_p} PBP, {tot_b} boxscore-only), {tot_c} cached, {tot_fail} failed."
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
