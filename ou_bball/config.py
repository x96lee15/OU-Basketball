"""Configuration constants and season definitions for the OU Basketball pipeline."""

from __future__ import annotations

BASE_URL = "https://goldengrizzlies.com"
SCHEDULE_URL_TEMPLATE = f"{BASE_URL}/sports/mens-basketball/schedule/{{season}}"
LEGACY_FTP_BASE = "http://oaklandu_ftp.sidearmsports.com/custompages/sports/m-baskbl/stats"

DEFAULT_BUILD_DIR = "build"
DEFAULT_OUTPUT_CSV = "oakland_complete_3pt_stats.csv"
DEFAULT_REPORT_DIR = "reports"
DEFAULT_WEB_DATA_JSON = "web/public/data/ou_3pt_data.json"
DEFAULT_NCAA_STREAKS_CACHE = "build/ncaa_streaks.json"
DEFAULT_ROSTER_CACHE = "build/current_roster.json"
DEFAULT_HISTORICAL_ARCHIVE = "data/historical_games_archive.json.gz"
DEFAULT_TEAM_SEASONS_JSON = "data/official_team_seasons.json"
DEFAULT_RECORDBOOK_SEASONS_JSON = "data/historical_recordbook_seasons.json"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

# Earliest season with box score / game log coverage on goldengrizzlies.com is 2008-09.
FIRST_AVAILABLE_SEASON_START = 2008
LATEST_SEASON_START = 2026


def build_season_list(
    start_year: int = FIRST_AVAILABLE_SEASON_START,
    end_year: int = LATEST_SEASON_START,
) -> list[str]:
    """Return season strings (e.g., ['2008-09', ..., '2026-27']) newest-first."""
    seasons = [f"{y}-{str(y + 1)[-2:]}" for y in range(start_year, end_year + 1)]
    return list(reversed(seasons))


# Official Oakland University Athletic Communications Game Notes anchor:
# Entering Game 8 vs. Purdue (through 2026-11-18 at Arizona State), Oakland had made
# at least one 3-pointer in 1,206 consecutive games. Each subsequent game with >= 1 3PM
# increments the live streak automatically; a 0-3PM game resets it to 0.
STREAK_ANCHOR_DATE = "2026-11-18"
STREAK_ANCHOR_COUNT = 1206
STREAK_LAST_ZERO_DATE = "1988-01-30"
STREAK_LAST_ZERO_OPPONENT = "Wayne State"
STREAK_NCAA_RANK_NOTE = "4th among NCAA D-I (behind Duke, UNLV, and East Tennessee State)"

# Exact / token-level team labels used for Oakland in modern and legacy game logs.
# Note: 'M-514' is Oakland University's NCAA organization ID used in some Sidearm XML feeds.
OAKLAND_TEAM_ALIASES = frozenset({
    "OAK",
    "OAKL",
    "OAKLAND",
    "OAKLAND UNIVERSITY",
    "OAKLAND UNIV",
    "OAKLAND U",
    "OAKLAND U.",
    "GOLDEN GRIZZLIES",
    "OU",
    "M-514",
})

# Generic placeholder labels emitted by legacy parsers when team names aren't in a column.
GENERIC_SIDE_LABELS = frozenset({"HOME", "VISITOR", "VISITORS", "AWAY", "UNKNOWN", ""})
