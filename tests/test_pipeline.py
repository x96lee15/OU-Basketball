"""Automated unit tests for the OU Basketball 3-point statistics pipeline."""

from __future__ import annotations

import csv
import os
import tempfile
import unittest

from ou_bball.analyzer import analyze_game_record
from ou_bball.report import compute_three_point_streak, generate_reports
from ou_bball.normalize import (
    compute_elapsed_seconds,
    extract_opponent_rank,
    is_oakland_team_label,
    match_player_to_roster,
    normalize_opponent_name,
    normalize_player_name,
)
from ou_bball.parsers.legacy import parse_legacy_game
from ou_bball.parsers.schedule import (
    build_candidate_boxscore_urls,
    inspect_recap_html,
    parse_schedule_html,
)
from ou_bball.parsers.sidearm import parse_sidearm_game

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NormalizationTests(unittest.TestCase):
    def test_player_name_normalization(self) -> None:
        cases = {
            "KANGAS, Erik": "Erik Kangas",
            "Kangas, Erik": "Erik Kangas",
            "WALKER,Martez": "Martez Walker",
            "HILL-MAIS,XAVIER": "Xavier Hill-Mais",
            "MADDOX JR.,TRAY": "Tray Maddox Jr.",
            "MADDOX,TRAY": "Tray Maddox Jr.",
            "Felder, Kahlil": "Kay Felder",
            "Felder, Kay": "Kay Felder",
            "BOWMAN II,LORNE": "Lorne Bowman II",
            "COLE,DQ": "DQ Cole",
            "McCUNE, Tommie": "Tommie McCune",
            "Travis Bader": "Travis Bader",
            "DORSEY-WALKER, S.": "S. Dorsey-Walker",
            "WHITE II,BRETT": "Brett White II",
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(normalize_player_name(raw), expected)

    def test_match_player_to_roster_initial(self) -> None:
        roster = ["Sherron Dorsey-Walker", "Max Hooper", "Kay Felder"]
        self.assertEqual(match_player_to_roster("DORSEY-WALKER, S.", roster), "Sherron Dorsey-Walker")
        self.assertEqual(match_player_to_roster("HOOPER,MAX", roster), "Max Hooper")

    def test_opponent_normalization_and_rank(self) -> None:
        self.assertEqual(normalize_opponent_name("#7Michigan"), "Michigan")
        self.assertEqual(normalize_opponent_name("#11/18 Michigan State"), "Michigan State")
        self.assertEqual(normalize_opponent_name("#RV/23 Michigan State"), "Michigan State")
        self.assertEqual(normalize_opponent_name("[RV] Arkansas"), "Arkansas")
        self.assertEqual(normalize_opponent_name("[RV/RV] Arkansas"), "Arkansas")
        self.assertEqual(normalize_opponent_name("[7] Northern Kentucky"), "Northern Kentucky")
        self.assertEqual(normalize_opponent_name("No. 5 seed IPFW (Semifinals)"), "Purdue Fort Wayne")
        self.assertEqual(normalize_opponent_name("University_of_Illinois_-_Chicago"), "UIC")
        self.assertEqual(normalize_opponent_name("South_Dakota_St."), "South Dakota State")
        self.assertEqual(normalize_opponent_name("Michigan_State_University"), "Michigan State")
        self.assertEqual(normalize_opponent_name("Alma College (Exh.)"), "Alma College")

        self.assertEqual(extract_opponent_rank("#7 Michigan"), 7)
        self.assertEqual(extract_opponent_rank("#11/18 Michigan State"), 11)
        self.assertEqual(extract_opponent_rank("#RV/23 Michigan State"), 23)
        self.assertEqual(extract_opponent_rank("RV/23 Michigan State"), 23)
        self.assertEqual(extract_opponent_rank("#23/RV Michigan State"), 23)
        self.assertEqual(extract_opponent_rank("No. 3 Kansas"), 3)
        self.assertIsNone(extract_opponent_rank("#4 seed Texas"))
        self.assertIsNone(extract_opponent_rank("#RV Boise State"))
        self.assertIsNone(extract_opponent_rank("[RV] Arkansas"))

    def test_team_label_resolution(self) -> None:
        for lbl in ("OAK", "Oak", "Oakland", "Oakland University", "OU", "M-514", "Golden Grizzlies"):
            self.assertTrue(is_oakland_team_label(lbl, "Michigan State"))

        for lbl in ("SIU", "UMKC", "Home", "Visitor", "Unknown", "MSU", ""):
            self.assertFalse(is_oakland_team_label(lbl, "UMKC"))

        # Guard against "OU" colliding with Oklahoma
        self.assertFalse(is_oakland_team_label("OU", "Oklahoma"))
        self.assertTrue(is_oakland_team_label("OU", "Oklahoma State"))

    def test_elapsed_seconds(self) -> None:
        self.assertEqual(compute_elapsed_seconds(1, "19:01"), 59)
        self.assertEqual(compute_elapsed_seconds(1, "00:00"), 1200)
        self.assertEqual(compute_elapsed_seconds(2, "19:45"), 1215)
        self.assertEqual(compute_elapsed_seconds(3, "04:30"), 2430)
        self.assertIsNone(compute_elapsed_seconds(0, "7:00"))
        self.assertIsNone(compute_elapsed_seconds(1, "--"))


class ScheduleAndRecapTests(unittest.TestCase):
    def test_recap_skips_teamstat_and_finds_boxscore(self) -> None:
        html = """
        <html><head><title>Oakland Tops Utah Valley</title></head><body><article>
          <a href="http://www.ougrizzlies.com/sports/m-baskbl/stats/2011-2012/teamstat.html">Season Stats</a>
          <a href="/documents/2018/5/21/boxscore.pdf">Box Score (PDF)</a>
          <a href="http://www.ougrizzlies.com/sports/m-baskbl/stats/2011-2012/uvu1125.html">Box Score</a>
        </article></body></html>
        """
        url, is_exh = inspect_recap_html(html)
        self.assertEqual(url, "http://www.ougrizzlies.com/sports/m-baskbl/stats/2011-2012/uvu1125.html")
        self.assertFalse(is_exh)

    def test_recap_detects_exhibition(self) -> None:
        html = """
        <html><head><title>Oakland Rolls Past GVSU in Exhibition Game</title></head>
        <body><article><h1>Oakland Rolls Past GVSU in Exhibition Game</h1></article></body></html>
        """
        _, is_exh = inspect_recap_html(html)
        self.assertTrue(is_exh)

    def test_migrated_aspx_candidates(self) -> None:
        url = "https://goldengrizzlies.com/sports/2018/5/31/_m_baskbl_stats_2016_2017_gm1bgsu_html.aspx"
        cands = build_candidate_boxscore_urls(url, "2016-17")
        self.assertEqual(
            cands[0],
            "http://oaklandu_ftp.sidearmsports.com/custompages/sports/m-baskbl/stats/2016-2017/gm1bgsu.htm",
        )
        self.assertIn(url, cands)

    def test_schedule_html_exhibition_detection(self) -> None:
        html = """
        <ul>
          <li class="sidearm-schedule-game sidearm-schedule-home-game sidearm-schedule-game-completed" data-game-id="13040">
            <div class="sidearm-schedule-game-opponent-date"><span>Nov 2 (Thu)</span></div>
            <div class="sidearm-schedule-game-opponent-name"><a>Rochester College</a></div>
            <div class="sidearm-schedule-game-result"><span>W,</span><span>91-73</span></div>
          </li>
          <li class="sidearm-schedule-game sidearm-schedule-home-game sidearm-schedule-game-completed" data-game-id="13041">
            <div class="sidearm-schedule-game-opponent-date"><span>Nov 6 (Mon)</span></div>
            <div class="sidearm-schedule-game-opponent-name"><a>Davenport (Exh.)</a></div>
            <div class="sidearm-schedule-game-result"><span>W,</span><span>102-61</span></div>
            <a href="/sports/mens-basketball/stats/2025-26/davenport-exh-/boxscore/13041">Box Score</a>
          </li>
          <li class="sidearm-schedule-game sidearm-schedule-away-game sidearm-schedule-game-completed" data-game-id="13043">
            <div class="sidearm-schedule-game-opponent-date"><span>Nov 10 (Fri)</span></div>
            <div class="sidearm-schedule-game-opponent-name"><a>#7 Michigan</a></div>
            <div class="sidearm-schedule-game-result"><span>L,</span><span>78-121</span></div>
            <a href="/sports/mens-basketball/stats/2025-26/michigan/boxscore/13043">Box Score</a>
          </li>
        </ul>
        """
        sched = parse_schedule_html(html, "2025-26", "https://goldengrizzlies.com/sports/mens-basketball/schedule/2025-26")
        self.assertEqual(len(sched.games), 3)
        # Nov 2 game precedes Nov 6 exhibition -> also flagged as exhibition
        self.assertTrue(sched.games[0].is_exhibition)
        self.assertIn("precedes_exhibition", sched.games[0].exhibition_reasons)
        self.assertTrue(sched.games[1].is_exhibition)
        self.assertFalse(sched.games[2].is_exhibition)
        self.assertEqual(sched.games[2].opponent, "Michigan")
        self.assertEqual(sched.games[2].opponent_rank, 7)
        self.assertEqual(sched.games[2].location, "Away")
        self.assertEqual(sched.games[2].result, "L")
        self.assertEqual(sched.games[2].oakland_score, 78)
        self.assertEqual(sched.games[2].opponent_score, 121)


class AnalyzerRegressionTests(unittest.TestCase):
    def test_no_opponent_player_false_positive(self) -> None:
        """Ensure SIU's Barret Benson and UMKC's Reggie Hamilton are NOT attributed to Oakland."""
        game = {
            "schema_version": 2,
            "season": "2019-20",
            "game_date": "2019-11-10",
            "game_id": "6805",
            "opponent": "Southern Illinois",
            "location": "Neutral",
            "is_exhibition": False,
            "pbp_available": True,
            "oakland_roster": ["Xavier Hill-Mais", "Kevin Kangu", "Blake Lampman"],
            "boxscore_3pt": {"oakland_3pm": 3, "oakland_3pa": 14, "opponent_3pm": 7, "opponent_3pa": 20},
            "plays": [
                {
                    "period": 1,
                    "clock": "19:42",
                    "team": "SIU",
                    "team_side": "opponent",
                    "player": "Barret Benson",
                    "event_type": "shot",
                    "shot_type": "3pt",
                    "shot_result": "made",
                },
                {
                    "period": 1,
                    "clock": "15:10",
                    "team": "Oak",
                    "team_side": "oakland",
                    "player": "Blake Lampman",
                    "event_type": "shot",
                    "shot_type": "3pt",
                    "shot_result": "made",
                },
            ],
        }
        row, _ = analyze_game_record(game)
        self.assertEqual(row["First_3Pt_Player"], "Blake Lampman")
        self.assertEqual(row["First_3Pt_Clock"], "15:10")
        self.assertEqual(row["Opponent_First_3Pt_Player"], "Barret Benson")
        self.assertEqual(row["Oakland_3PM"], 3)
        self.assertEqual(row["Oakland_3PA"], 14)

    def test_in_game_consecutive_make_and_miss_runs(self) -> None:
        game = {
            "schema_version": 2,
            "season": "2013-14",
            "game_date": "2013-11-26",
            "game_id": "wmu",
            "opponent": "Western Michigan",
            "location": "Home",
            "is_exhibition": False,
            "pbp_available": True,
            "oakland_roster": ["Travis Bader"],
            "boxscore_3pt": {"oakland_3pm": 3, "oakland_3pa": 7},
            "plays": [
                {"period": 1, "clock": "19:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "missed"},
                {"period": 1, "clock": "18:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "made"},
                {"period": 1, "clock": "17:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "made"},
                {"period": 1, "clock": "16:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "made"},
                {"period": 1, "clock": "15:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "missed"},
                {"period": 1, "clock": "14:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "missed"},
                {"period": 2, "clock": "19:00", "team_side": "oakland", "player": "Travis Bader", "shot_type": "3pt", "shot_result": "missed"},
            ],
        }
        row, _ = analyze_game_record(game)
        self.assertEqual(row["Max_Consecutive_3PM"], 3)
        self.assertEqual(row["Max_Consecutive_3PM_Window"], "1H 18:00 -> 1H 16:00")
        self.assertEqual(row["Max_Consecutive_3PMiss"], 3)
        self.assertEqual(row["Max_Consecutive_3PMiss_Window"], "1H 15:00 -> 2H 19:00")

    def test_legacy_parser_ignores_period_zero_clock(self) -> None:
        html = """
        <html><head><title>Oakland vs Cleveland State</title></head><body>
        <pre>
        Men's Basketball
        02/05/21 7:00 PM at Cleveland, OH
        </pre></body></html>
        """
        parsed = parse_legacy_game(html, location="Away", opponent_name="Cleveland State")
        self.assertIsNone(parsed)


class InlineParserTests(unittest.TestCase):
    """Self-contained parser tests covering modern Sidearm, legacy <pre>, and legacy <table>."""

    def test_sidearm_boxscore_and_pbp(self) -> None:
        html = """
        <html><body>
          <h3>Oakland 78</h3>
          <table>
            <thead><tr><th>##</th><th>Player</th><th>FG</th><th>3PT</th><th>PTS</th></tr></thead>
            <tbody>
              <tr><td>10</td><td><a class="boxscore_player_link" href="/sports/mens-basketball/roster/brett-white-ii/1">White II, Brett</a></td><td>5-9</td><td data-label="3PT">5-8</td><td>15</td></tr>
              <tr><td>55</td><td><a class="boxscore_player_link" href="/sports/mens-basketball/roster/brody-robinson/2">Robinson, Brody</a></td><td>3-7</td><td data-label="3PT">3-7</td><td>9</td></tr>
              <tr><td>Totals</td><td></td><td>8-16</td><td data-label="3PT">8-15</td><td>78</td></tr>
            </tbody>
          </table>
          <h3>Youngstown St. 70</h3>
          <table>
            <thead><tr><th>##</th><th>Player</th><th>FG</th><th>3PT</th><th>PTS</th></tr></thead>
            <tbody>
              <tr><td>01</td><td>Smith, John</td><td>4-10</td><td data-label="3PT">2-6</td><td>10</td></tr>
              <tr><td>Totals</td><td></td><td>20-50</td><td data-label="3PT">6-20</td><td>70</td></tr>
            </tbody>
          </table>
          <div id="period-1">
            <table class="play-by-play">
              <thead><tr><th>Time</th><th>Oak</th><th>Score</th><th>Ind</th><th>Score</th><th>YSU</th></tr></thead>
              <tbody>
                <tr><td>19:10</td><td></td><td>0</td><td></td><td>3</td><td>GOOD 3PTR by SMITH,JOHN</td></tr>
                <tr><td>18:45</td><td>GOOD 3PTR by ROBINSON,BRODY</td><td>3</td><td></td><td>3</td><td></td></tr>
                <tr><td>--</td><td>ASSIST by WHITE II,BRETT</td><td>3</td><td></td><td>3</td><td></td></tr>
              </tbody>
            </table>
          </div>
        </body></html>
        """
        parsed = parse_sidearm_game(html, location="Away", opponent_name="Youngstown State")
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed.oakland_3pm, 8)
        self.assertEqual(parsed.oakland_3pa, 15)
        self.assertEqual(parsed.opponent_3pm, 6)
        self.assertEqual(parsed.opponent_3pa, 20)
        self.assertEqual(len(parsed.plays), 3)
        self.assertEqual(parsed.plays[0]["team_side"], "opponent")
        self.assertEqual(parsed.plays[1]["team_side"], "oakland")
        self.assertEqual(parsed.plays[1]["player"], "Brody Robinson")
        # "--" clock carries forward last valid clock
        self.assertEqual(parsed.plays[2]["clock"], "18:45")

    def test_legacy_pre_boxscore_and_pbp(self) -> None:
        html = """
        <html><head><title>Oakland University vs Iowa Hawkeyes (11/23/08)</title></head><body>
        <pre>
        VISITORS: Oakland University 1-3
                                  TOT-FG  3-PT         REBOUNDS
        ## Player Name            FG-FGA FG-FGA FT-FTA OF DE TOT PF TP A TO BLK S MIN
        30 Kangas, Erik........ g  6-15   4-11   2-2    1  2  3   1  18 1 1 0 1 36
           Totals..............   22-51   7-19   6-11   9 15 24  20  57 10 11 2 7 200
        HOME TEAM: Iowa Hawkeyes 4-0
                                  TOT-FG  3-PT         REBOUNDS
        ## Player Name            FG-FGA FG-FGA FT-FTA OF DE TOT PF TP A TO BLK S MIN
        01 Tucker, Anthony..... g  7-12   5-10   0-0    1  5  6   1  19 1 1 0 0 35
           Totals..............   22-40  10-25  12-18   7 24 31  12  66 19 16 1 6 200
        </pre>
        <pre>
        Play-by-Play
        11/23/08 5:05 p.m. at Iowa City, IA
        1st PERIOD Play-by-Play (Page 1)
        HOME TEAM: Iowa Hawkeyes                        TIME   SCORE  MAR  VISITORS: Oakland University
        GOOD! 3 PTR by Tucker, Anthony                  17:05   3-0   H 3
                                                        14:09   3-3   T 1  GOOD! 3 PTR by Kangas, Erik
                                                        13:50   3-4   V 1  GOOD! FT SHOT by Kangas, Erik
        MISSED JUMPER by Tucker, Anthony                13:20              REBOUND (DEF) by Kangas, Erik
        FOUL by Tucker, Anthony                         13:00
        TURNOVR by Tucker, Anthony                      12:40              STEAL by Kangas, Erik
        MISSED 3 PTR by Tucker, Anthony                 12:10              REBOUND (DEF) by Kangas, Erik
        </pre></body></html>
        """
        parsed = parse_legacy_game(html, location="Away", opponent_name="Iowa")
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed.oakland_3pm, 7)
        self.assertEqual(parsed.oakland_3pa, 19)
        oak_3s = [
            p for p in parsed.plays
            if p["team_side"] == "oakland" and p["shot_type"] == "3pt" and p["shot_result"] == "made"
        ]
        self.assertEqual(len(oak_3s), 1)
        self.assertEqual(oak_3s[0]["player"], "Erik Kangas")
        # Free throws must be classified as 'ft', not '2pt'
        fts = [p for p in parsed.plays if p["shot_type"] == "ft"]
        self.assertEqual(len(fts), 1)
        # Period-0 header line ("5:05 p.m.") must not produce any plays
        self.assertTrue(all(p["period"] >= 1 for p in parsed.plays))


class ReportGeneratorTests(unittest.TestCase):
    def test_generate_markdown_and_html_reports(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = os.path.join(tmp, "stats.csv")
            report_dir = os.path.join(tmp, "reports")
            fieldnames = [
                "Season", "Game_Date", "Game_ID", "Location", "Opponent", "Opponent_Rank",
                "Result", "Oakland_Score", "Opponent_Score", "Oakland_3PM", "Oakland_3PA",
                "Oakland_3P_Pct", "Opponent_3PM", "Opponent_3PA", "First_3Pt_Player",
                "First_3Pt_Period", "First_3Pt_Clock", "First_3Pt_Elapsed_Sec",
                "Opponent_First_3Pt_Player", "Opponent_First_3Pt_Period", "Opponent_First_3Pt_Clock",
                "PBP_Available", "Boxscore_URL",
            ]
            rows = [
                {
                    "Season": "2024-25", "Game_Date": "2025-02-21", "Game_ID": "12052",
                    "Location": "Away", "Opponent": "Purdue Fort Wayne", "Opponent_Rank": "",
                    "Result": "L", "Oakland_Score": "66", "Opponent_Score": "80",
                    "Oakland_3PM": "1", "Oakland_3PA": "21", "Oakland_3P_Pct": "0.048",
                    "Opponent_3PM": "10", "Opponent_3PA": "25", "First_3Pt_Player": "DQ Cole",
                    "First_3Pt_Period": "1", "First_3Pt_Clock": "19:08", "First_3Pt_Elapsed_Sec": "52",
                    "Opponent_First_3Pt_Player": "Opp", "Opponent_First_3Pt_Period": "1",
                    "Opponent_First_3Pt_Clock": "18:00", "PBP_Available": "True", "Boxscore_URL": "",
                },
                {
                    "Season": "2020-21", "Game_Date": "2020-12-13", "Game_ID": "7222",
                    "Location": "Away", "Opponent": "Michigan State", "Opponent_Rank": "4",
                    "Result": "L", "Oakland_Score": "91", "Opponent_Score": "109",
                    "Oakland_3PM": "18", "Oakland_3PA": "34", "Oakland_3P_Pct": "0.529",
                    "Opponent_3PM": "12", "Opponent_3PA": "28", "First_3Pt_Player": "Rashad Williams",
                    "First_3Pt_Period": "2", "First_3Pt_Clock": "12:54", "First_3Pt_Elapsed_Sec": "1626",
                    "Opponent_First_3Pt_Player": "Opp", "Opponent_First_3Pt_Period": "1",
                    "Opponent_First_3Pt_Clock": "19:00", "PBP_Available": "True", "Boxscore_URL": "",
                },
            ]
            with open(csv_path, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=fieldnames)
                w.writeheader()
                w.writerows(rows)

            web_json = os.path.join(tmp, "ou_3pt_data.json")
            res = generate_reports(csv_path=csv_path, report_dir=report_dir, build_dir="", web_json_path=web_json)
            self.assertEqual(res.total_games, 2)
            self.assertTrue(os.path.exists(res.markdown_path))
            self.assertTrue(os.path.exists(res.html_path))
            self.assertTrue(os.path.exists(web_json))

            with open(res.markdown_path, encoding="utf-8") as f:
                md = f.read()
            self.assertIn("DQ Cole", md)
            self.assertIn("18–34", md)
            self.assertIn("Purdue Fort Wayne", md)

            with open(res.html_path, encoding="utf-8") as f:
                html_txt = f.read()
            self.assertIn("Minute of Oakland's First Made 3-Pointer", html_txt)
            self.assertIn("Rashad Williams", html_txt)

    def test_three_point_streak_increments_and_resets(self) -> None:
        rows = [
            {"Season": "2026-27", "Game_Date": "2026-11-18", "Game_ID": "1", "Opponent": "Arizona State", "Location": "Away", "Oakland_3PM": "7", "Oakland_3PA": "23"},
            {"Season": "2026-27", "Game_Date": "2026-11-20", "Game_ID": "2", "Opponent": "Purdue", "Location": "Away", "Oakland_3PM": "4", "Oakland_3PA": "19"},
            {"Season": "2026-27", "Game_Date": "2026-11-27", "Game_ID": "3", "Opponent": "Houston", "Location": "Away", "Oakland_3PM": "6", "Oakland_3PA": "20"},
        ]
        s = compute_three_point_streak(rows)
        self.assertTrue(s["active"])
        self.assertEqual(s["count"], 1208)
        self.assertEqual(s["gamesSinceAnchor"], 2)

        # If a future game has 0 made 3-pointers, streak resets cleanly
        rows.append({"Season": "2026-27", "Game_Date": "2026-12-02", "Game_ID": "4", "Opponent": "NKU", "Location": "Home", "Oakland_3PM": "0", "Oakland_3PA": "15"})
        s2 = compute_three_point_streak(rows)
        self.assertFalse(s2["active"])
        self.assertEqual(s2["count"], 0)
        self.assertEqual(s2["lastZeroDate"], "2026-12-02")


class NcaaStreakTrackerTests(unittest.TestCase):
    def test_evaluate_extend_close_call_and_snap(self) -> None:
        from ou_bball.ncaa_streaks import TrackedProgram, evaluate_team_streak

        prog = TrackedProgram(
            school="Test U",
            espn_id="999",
            abbr="TST",
            conference="Test Conf",
            anchor_date="2026-11-24",
            anchor_count=1200,
        )
        res = evaluate_team_streak(
            prog,
            [
                {"eventId": "1", "date": "2026-11-25", "opponent": "Alpha", "threePm": 8, "threePa": 20},
                {"eventId": "2", "date": "2026-11-27", "opponent": "Beta", "threePm": 1, "threePa": 15},
            ],
        )
        self.assertTrue(res["active"])
        self.assertEqual(res["count"], 1202)
        self.assertEqual(len(res["closeCalls"]), 1)
        self.assertEqual(res["closeCalls"][0]["opponent"], "Beta")

        # Now test a 0-for-12 snap
        snapped = evaluate_team_streak(
            prog,
            [
                {"eventId": "1", "date": "2026-11-25", "opponent": "Alpha", "threePm": 8, "threePa": 20},
                {"eventId": "2", "date": "2026-11-28", "opponent": "Gamma", "threePm": 0, "threePa": 12},
            ],
        )
        self.assertFalse(snapped["active"])
        self.assertEqual(snapped["count"], 0)
        self.assertEqual(snapped["snappedAt"], 1201)
        self.assertEqual(snapped["snappedOpponent"], "Gamma")
        self.assertEqual(snapped["snappedLine"], "0–12")

    def test_leaderboard_promotes_teams_when_leader_snaps(self) -> None:
        import json
        from ou_bball.ncaa_streaks import NCAA_TRACKED_PROGRAMS, build_ncaa_streaks_leaderboard, evaluate_team_streak

        with tempfile.TemporaryDirectory() as tmp:
            cache_path = os.path.join(tmp, "ncaa.json")
            teams = []
            for p in NCAA_TRACKED_PROGRAMS:
                if p.school == "Duke":
                    teams.append(
                        evaluate_team_streak(
                            p,
                            [{"eventId": "1", "date": "2026-11-26", "opponent": "Rival", "threePm": 0, "threePa": 14}],
                        )
                    )
                else:
                    teams.append(evaluate_team_streak(p, []))
            with open(cache_path, "w", encoding="utf-8") as f:
                json.dump({"syncedAt": "2026-11-28T20:00:00Z", "teams": teams}, f)

            oak = {"active": True, "count": 1208, "asOfDate": "2026-11-27", "anchorDate": "2026-11-18", "anchorCount": 1206, "gamesSinceAnchor": 2}
            board = build_ncaa_streaks_leaderboard(oak, cache_path=cache_path)
            self.assertEqual(len(board["top10"]), 10)
            self.assertEqual(len(board["snappedTeams"]), 1)
            self.assertEqual(board["snappedTeams"][0]["school"], "Duke")
            # Oakland moves up to 3rd behind UNLV and East Tennessee State, and Long Island enters Top 10!
            self.assertEqual(board["oaklandRank"], 3)
            self.assertIn("3rd among NCAA D-I", board["ncaaRankNote"])
            self.assertIn("Long Island", [t["school"] for t in board["top10"]])


class CurrentRosterTests(unittest.TestCase):
    def test_roster_lookup_and_report_tagging(self) -> None:
        import json
        from ou_bball.roster import build_roster_lookup, canonical_roster_key

        roster = {
            "season": "2026-27",
            "players": [
                {"name": "Nassim Mashhour", "jersey": "0", "position": "G", "classYear": "Jr."},
                {"name": "Chris Fields Jr.", "jersey": "2", "position": "F", "classYear": "Sr."},
            ],
        }
        lookup = build_roster_lookup(roster)
        self.assertIn(canonical_roster_key("Nassim Mashhour"), lookup)
        self.assertIn(canonical_roster_key("Chris Fields Jr"), lookup)
        self.assertEqual(lookup[canonical_roster_key("Nassim Mashhour")]["jersey"], "0")

        with tempfile.TemporaryDirectory() as tmp:
            roster_path = os.path.join(tmp, "roster.json")
            with open(roster_path, "w", encoding="utf-8") as f:
                json.dump(roster, f)
            csv_path = os.path.join(tmp, "stats.csv")
            report_dir = os.path.join(tmp, "reports")
            web_json = os.path.join(tmp, "ou_3pt_data.json")
            fieldnames = [
                "Season", "Game_Date", "Game_ID", "Location", "Opponent", "Opponent_Rank",
                "Result", "Oakland_Score", "Opponent_Score", "Oakland_3PM", "Oakland_3PA",
                "Oakland_3P_Pct", "Opponent_3PM", "Opponent_3PA", "First_3Pt_Player",
                "First_3Pt_Period", "First_3Pt_Clock", "First_3Pt_Elapsed_Sec",
                "Opponent_First_3Pt_Player", "Opponent_First_3Pt_Period", "Opponent_First_3Pt_Clock",
                "PBP_Available", "Boxscore_URL",
            ]
            with open(csv_path, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=fieldnames)
                w.writeheader()
                w.writerow({
                    "Season": "2026-27", "Game_Date": "2026-11-27", "Game_ID": "999",
                    "Location": "Away", "Opponent": "Houston", "Opponent_Rank": "",
                    "Result": "L", "Oakland_Score": "45", "Opponent_Score": "81",
                    "Oakland_3PM": "7", "Oakland_3PA": "22", "Oakland_3P_Pct": "0.318",
                    "Opponent_3PM": "10", "Opponent_3PA": "24", "First_3Pt_Player": "Nassim Mashhour",
                    "First_3Pt_Period": "1", "First_3Pt_Clock": "11:38", "First_3Pt_Elapsed_Sec": "502",
                    "Opponent_First_3Pt_Player": "Opp", "Opponent_First_3Pt_Period": "1",
                    "Opponent_First_3Pt_Clock": "19:00", "PBP_Available": "True", "Boxscore_URL": "",
                })
            res = generate_reports(
                csv_path=csv_path,
                report_dir=report_dir,
                build_dir="",
                web_json_path=web_json,
                roster_cache_path=roster_path,
            )
            with open(res.markdown_path, encoding="utf-8") as f:
                md = f.read()
            self.assertIn("Current 2026-27 Roster", md)
            self.assertIn("Chris Fields Jr.", md)
            with open(web_json, encoding="utf-8") as f:
                payload = json.load(f)
            self.assertEqual(payload["currentRoster"]["season"], "2026-27")
            self.assertEqual(len(payload["currentRoster"]["players"]), 2)


    def test_analyze_build_dir_ignores_metadata_caches(self) -> None:
        # Ensure non-game metadata JSONs in build/ (e.g., ncaa_streaks.json, current_roster.json) are skipped
        with tempfile.TemporaryDirectory() as tmp:
            with open(os.path.join(tmp, "ncaa_streaks.json"), "w", encoding="utf-8") as f:
                f.write('{"syncedAt": "2026-12-01", "teams": []}')
            with open(os.path.join(tmp, "current_roster.json"), "w", encoding="utf-8") as f:
                f.write('{"season": "2026-27", "players": []}')
            out_csv = os.path.join(tmp, "out.csv")
            from ou_bball.analyzer import analyze_build_dir
            rep = analyze_build_dir(build_dir=tmp, output_csv=out_csv)
            self.assertEqual(rep.regular_games_exported, 0)

    def test_historical_archive_pack_and_unpack_roundtrip(self) -> None:
        import json
        from ou_bball.archive import pack_historical_archive, unpack_historical_archive

        with tempfile.TemporaryDirectory() as tmp:
            src_build = os.path.join(tmp, "src_build")
            os.makedirs(os.path.join(src_build, "2024-25"))
            os.makedirs(os.path.join(src_build, "2026-27"))
            sample_old = {
                "schema_version": 2,
                "season": "2024-25",
                "game_date": "2025-02-21",
                "game_id": "12052",
                "opponent_raw": "Purdue Fort Wayne",
                "location": "Away",
                "is_exhibition": False,
                "pbp_available": True,
                "plays": [
                    {"period": 1, "clock": "19:30", "team_side": "oakland", "shot_type": "2pt", "shot_result": "missed", "player": "A"},
                    {"period": 1, "clock": "19:08", "team_side": "oakland", "shot_type": "3pt", "shot_result": "made", "player": "DQ Cole"},
                ],
            }
            sample_cur = dict(sample_old, season="2026-27", game_date="2026-11-27", game_id="13525")
            with open(os.path.join(src_build, "2024-25", "game1.json"), "w", encoding="utf-8") as f:
                json.dump(sample_old, f)
            with open(os.path.join(src_build, "2026-27", "game2.json"), "w", encoding="utf-8") as f:
                json.dump(sample_cur, f)

            archive_path = os.path.join(tmp, "hist.json.gz")
            _, packed, size_bytes = pack_historical_archive(src_build, archive_path, before_season="2026-27")
            self.assertEqual(packed, 1)
            self.assertGreater(size_bytes, 0)

            dst_build = os.path.join(tmp, "dst_build")
            written, skipped = unpack_historical_archive(archive_path, dst_build)
            self.assertEqual(written, 1)
            self.assertEqual(skipped, 0)

            with open(os.path.join(dst_build, "2024-25", "game1.json"), encoding="utf-8") as f:
                unpacked = json.load(f)
            # Only 3pt plays kept, pbp_available explicitly preserved
            self.assertTrue(unpacked["pbp_available"])
            self.assertEqual(len(unpacked["plays"]), 1)
            self.assertEqual(unpacked["plays"][0]["player"], "DQ Cole")

            # Re-unpacking without overwrite keeps existing files untouched
            written2, skipped2 = unpack_historical_archive(archive_path, dst_build)
            self.assertEqual(written2, 0)
            self.assertEqual(skipped2, 1)

    def test_deep_pbp_analytics_assists_second_chance_and_clutch(self) -> None:
        from ou_bball.pbp_analytics import compute_deep_analytics, enrich_3pt_plays

        game = {
            "season": "2015-16",
            "game_date": "2016-02-01",
            "game_id": "5001",
            "opponent": "Detroit Mercy",
            "location": "Home",
            "oakland_score": 78,
            "opponent_score": 76,
            "plays": [
                {"period": 2, "clock": "01:15", "team_side": "oakland", "event_type": "rebound", "event_detail": "REBOUND OFF by HAYES,JALEN", "score": {"OAK": 75, "UDM": 76}},
                {"period": 2, "clock": "01:08", "team_side": "oakland", "player": "Max Hooper", "event_type": "shot", "shot_type": "3pt", "shot_result": "made", "score": {"OAK": 78, "UDM": 76}},
                {"period": 2, "clock": "01:08", "team_side": "oakland", "player": "Kay Felder", "event_type": "assist", "event_detail": "ASSIST by FELDER,KAY", "score": {"OAK": 78, "UDM": 76}},
            ],
        }
        enriched = enrich_3pt_plays(game)
        self.assertEqual(len(enriched), 1)
        self.assertEqual(enriched[0]["assisted_by"], "Kay Felder")
        self.assertTrue(enriched[0]["second_chance"])
        self.assertEqual(enriched[0]["oak_score_before"], 75)
        self.assertEqual(enriched[0]["opp_score_before"], 76)

        row = {
            "Season": "2015-16", "Game_Date": "2016-02-01", "Game_ID": "5001",
            "Location": "Home", "Opponent": "Detroit Mercy", "Result": "W",
            "Oakland_Score": "78", "Opponent_Score": "76",
            "Oakland_3PM": "10", "Oakland_3PA": "25", "Opponent_3PM": "7", "Opponent_3PA": "22",
        }
        ev_map = {
            ("2015-16", "2016-02-01", "5001"): [
                {
                    "period": 2, "clock": "01:08", "side": "oakland", "player": "Max Hooper", "made": True,
                    "assisted_by": "Kay Felder", "second_chance": True, "oak_score_before": 75, "opp_score_before": 76,
                }
            ]
        }
        deep = compute_deep_analytics([row], ev_map)
        self.assertEqual(deep["shotContext"]["assisted3pm"], 1)
        self.assertEqual(deep["shotContext"]["secondChance3pm"], 1)
        self.assertEqual(deep["clutch"]["clutch3pm"], 1)
        self.assertEqual(deep["clutch"]["goAhead3pm"], 1)
        self.assertEqual(deep["passerCombos"]["topDuos"][0]["passer"], "Kay Felder")
        self.assertEqual(deep["passerCombos"]["topDuos"][0]["shooter"], "Max Hooper")

    def test_espn_backfill_summary_parser_pbp_and_boxscore(self) -> None:
        from ou_bball.espn_backfill import parse_espn_game_summary

        comp = {
            "neutralSite": False,
            "competitors": [
                {"id": "2473", "homeAway": "away", "score": {"value": 71}, "winner": False, "team": {"location": "Oakland", "abbreviation": "OAK"}},
                {"id": "127", "homeAway": "home", "score": {"value": 75}, "winner": True, "curatedRank": {"current": 10}, "team": {"location": "Michigan State", "abbreviation": "MSU"}},
            ],
        }
        summary = {
            "boxscore": {
                "teams": [
                    {"team": {"id": "2473"}, "statistics": [{"name": "threePointFieldGoalsMade-threePointFieldGoalsAttempted", "displayValue": "7-22"}]},
                    {"team": {"id": "127"}, "statistics": [{"name": "threePointFieldGoalsMade-threePointFieldGoalsAttempted", "displayValue": "5-14"}]},
                ],
                "players": [
                    {
                        "team": {"id": "2473"},
                        "statistics": [
                            {
                                "names": ["MIN", "PTS", "FG", "3PT"],
                                "athletes": [
                                    {"athlete": {"displayName": "Brandon Cassise"}, "stats": ["38", "20", "7-21", "5-17"]},
                                    {"athlete": {"displayName": "Erik Kangas"}, "stats": ["30", "11", "4-10", "2-5"]},
                                ],
                            }
                        ],
                    }
                ],
            },
            "plays": [],
        }
        rec = parse_espn_game_summary("2007-08", "273280127", "2007-11-24T22:00Z", comp, summary)
        self.assertIsNotNone(rec)
        assert rec is not None
        self.assertEqual(rec["game_date"], "2007-11-24")
        self.assertEqual(rec["opponent"], "Michigan State")
        self.assertEqual(rec["opponent_rank"], 10)
        self.assertEqual(rec["boxscore_3pt"]["oakland_3pm"], 7)
        self.assertEqual(rec["boxscore_3pt"]["opponent_3pm"], 5)
        self.assertFalse(rec["pbp_available"])
        self.assertEqual(len(rec["boxscore_player_3pt"]), 2)
        self.assertEqual(rec["boxscore_player_3pt"][0]["player"], "Brandon Cassise")

    def test_team_seasons_merges_official_and_live(self) -> None:
        from ou_bball.team_seasons import build_team_seasons_payload

        official_path = os.path.join(REPO_ROOT, "data", "official_team_seasons.json")
        sample_rows = [
            {
                "Season": "2026-27",
                "Game_Date": "2026-11-10",
                "Result": "W",
                "Oakland_3PM": "10",
                "Oakland_3PA": "25",
                "Opponent_3PM": "6",
                "Opponent_3PA": "20",
                "PBP_Available": "True",
                "First_3Pt_Elapsed_Sec": "95",
                "First_3Pt_Player": "Brody Robinson",
            },
            {
                "Season": "2023-24",
                "Game_Date": "2024-03-21",
                "Result": "W",
                "Oakland_3PM": "15",
                "Oakland_3PA": "31",
                "Opponent_3PM": "9",
                "Opponent_3PA": "28",
                "PBP_Available": "True",
                "First_3Pt_Elapsed_Sec": "42",
                "First_3Pt_Player": "Jack Gohlke",
            },
        ]
        payload = build_team_seasons_payload(sample_rows, official_path=official_path)
        self.assertEqual(payload["seasonCount"], 28)
        self.assertEqual(payload["seasons"][0]["season"], "2026-27")
        self.assertTrue(payload["seasons"][0]["isLiveSeason"])
        self.assertEqual(payload["seasons"][0]["total3pm"], 10)
        self.assertEqual(payload["seasons"][-1]["season"], "1999-00")
        self.assertFalse(payload["seasons"][-1]["hasGameLog"])
        self.assertEqual(payload["seasons"][-1]["total3pm"], 271)

        s24 = next(s for s in payload["seasons"] if s["season"] == "2023-24")
        self.assertEqual(s24["total3pm"], 318)
        self.assertTrue(s24["hasGameLog"])
        self.assertEqual(s24["topFirst3Player"], "Jack Gohlke")
        self.assertGreaterEqual(len(payload["d2Milestones"]), 8)

    def test_historical_recordbook_seasons_loaded(self) -> None:
        from ou_bball.team_seasons import load_recordbook_seasons

        rb_path = os.path.join(REPO_ROOT, "data", "historical_recordbook_seasons.json")
        rb = load_recordbook_seasons(rb_path)
        self.assertEqual(rb["seasonCount"], 37)
        self.assertEqual(rb["totalGames"], 1014)
        self.assertEqual(rb["seasons"][0]["season"], "2003-04")
        self.assertEqual(rb["seasons"][-1]["season"], "1967-68")
        s88 = next(s for s in rb["seasons"] if s["season"] == "1987-88")
        ws = next(g for g in s88["games"] if g["gameDate"] == "1988-01-30")
        self.assertEqual(ws["opponent"], "Wayne State")
        self.assertEqual(ws["result"], "L")
        self.assertEqual(ws["oaklandScore"], 72)
        self.assertEqual(ws["opponentScore"], 88)


if __name__ == "__main__":
    unittest.main()
