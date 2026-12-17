"""Rollover regressions that need both seasons in the same store."""
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from aggregate import iter_participants
from ingest import collect_ladder_puuids, open_db
from publish import (MIN_PATCH_MATCHES, UNASSIGNED, assign_calendar_patches, calendar_patch,
                     current_patch, current_set, patch_counts, patch_source, publish, slice_scope)
from static_data import live_set
from trends import build_trends


def utc_ms(when):
    return int(datetime.fromisoformat(when).replace(tzinfo=timezone.utc).timestamp() * 1000)


class PatchCalendarTests(unittest.TestCase):
    def test_rollout_and_missing_dates_are_excluded(self):
        for when, expected in [
            ("2026-10-20 11:59", "18.4"),
            ("2026-10-20 12:00", None),
            ("2026-10-21", None),
            ("2026-10-22", "18.5"),
            ("2026-11-05", "18.6"),
            ("2026-11-17", None),
            ("2026-11-18", None),
            ("2026-11-19", "18.7"),
            ("2026-12-02", None),
            ("2026-12-03", "19.1"),
            ("2026-12-14 11:59", "19.1"),
            ("2026-12-14 12:00", None),
            ("2026-12-15", None),
            ("2026-12-16 23:59", None),
            ("2026-12-17", "19.2"),
        ]:
            with self.subTest(when=when):
                self.assertEqual(calendar_patch(utc_ms(when)), expected)
        gap = {"18.4": "2026-10-07", "18.6": "2026-11-04"}
        self.assertIsNone(calendar_patch(utc_ms("2026-10-23"), gap))

    def test_rebuild_corrects_old_labels_and_respects_ranked_set(self):
        conn = open_db(":memory:")
        self.addCleanup(conn.close)
        conn.executemany("INSERT INTO matches VALUES (?, 'na1', ?, ?, ?, ?, '{}', 0)", [
            ("old", utc_ms("2026-10-22"), "Calendar Version 18.4.0", 18, 1100),
            ("new", utc_ms("2026-12-06"), "TFT Unreal Version ?.?.?.?", 19, 1100),
            ("wrong_set", utc_ms("2026-12-06"), None, 18, 1100),
            ("normal", utc_ms("2026-11-29"), None, 18, 1090),
            ("reported", utc_ms("2026-12-06"), "Linux Version 16.16.123", 17, 1100),
        ])
        assign_calendar_patches(conn)
        versions = dict(conn.execute("SELECT match_id, game_version FROM matches"))
        self.assertEqual(versions["wrong_set"], UNASSIGNED)
        self.assertEqual(versions["reported"], "Linux Version 16.16.123")
        self.assertEqual(current_patch(conn, min_matches=1, tft_set=18), "18.5")
        self.assertEqual(current_patch(conn, min_matches=1, tft_set=19), "19.1")
        self.assertEqual(patch_source(conn, "19.1", 19), "calendar")

    def test_19_2_recovery_crawl_switches_only_at_the_ranked_match_threshold(self):
        conn = open_db(":memory:")
        self.addCleanup(conn.close)

        def seed(when, count):
            conn.executemany("INSERT INTO matches VALUES (?, 'sg2', ?, 'TFT Unreal Version ?.?.?.?', "
                             "19, 1100, '{}', 0)", [(f"{when}-{i}", utc_ms(when)) for i in range(count)])

        seed("2026-12-14 11:56", MIN_PATCH_MATCHES + 500)
        seed("2026-12-16", 10)
        seed("2026-12-17 02:00", MIN_PATCH_MATCHES - 1)
        assign_calendar_patches(conn)
        self.assertEqual(current_patch(conn, tft_set=19), "19.1")
        seed("2026-12-17 10:00", 1)
        assign_calendar_patches(conn)
        self.assertEqual(current_patch(conn, tft_set=19), "19.2")
        self.assertEqual(patch_counts(conn, 19), {(19, 1): MIN_PATCH_MATCHES + 500,
                                                 (19, 2): MIN_PATCH_MATCHES})

    def test_unassigned_days_can_still_extend_trends(self):
        conn = open_db(":memory:")
        self.addCleanup(conn.close)
        raw = json.dumps({"info": {"queue_id": 1100, "participants": [{"placement": 1}]}})
        conn.executemany("INSERT INTO matches VALUES (?, 'na1', ?, NULL, 19, 1100, ?, 0)", [
            ("baseline", utc_ms("2026-12-06"), raw),
            ("rollout", utc_ms("2026-12-15"), raw),
        ])
        assign_calendar_patches(conn)
        selected = current_patch(conn, tft_set=19)
        self.assertEqual(selected, "19.1")
        _, _, last_match = slice_scope(conn, {}, selected, 19)
        self.assertEqual(last_match, utc_ms("2026-12-06") // 1000)
        with patch("trends.MIN_DAY_TOTAL", 1):
            trends = build_trends(conn, tft_set=19)
        self.assertEqual(trends["days"], ["2026-12-06", "2026-12-15"])
        self.assertIsNone(trends["day_patches"]["2026-12-15"])

    def test_no_eligible_patch_keeps_previous_build(self):
        with TemporaryDirectory() as tmp:
            db = Path(tmp) / "test.db"
            conn = open_db(db)
            conn.execute("INSERT INTO matches VALUES ('m', 'na1', ?, NULL, 19, 1100, '{}', 0)",
                         (utc_ms("2026-12-02"),))
            conn.commit()
            conn.close()
            root = Path(tmp) / "public"
            root.mkdir()
            current = root / "current"
            current.symlink_to("existing")
            with patch.multiple("publish", PUBLIC_DIR=root, BUILD_DIR=root / "builds", CURRENT=current), \
                    patch("static_data.load_all") as assets, patch("publish.team_planner_codes") as codes, \
                    self.assertLogs("publish", level="WARNING"), self.assertRaisesRegex(RuntimeError, "no ranked patch"):
                publish(str(db), tft_set=19)
            self.assertEqual(current.readlink(), Path("existing"))
            assets.assert_not_called()
            codes.assert_not_called()


class RolloverTests(unittest.TestCase):
    def test_single_set_cache_restricts_apex_boards_to_the_sampled_ladder(self):
        conn = open_db(":memory:")
        self.addCleanup(conn.close)
        players = ["early", "ladder", "late", "other_region"]
        raw = json.dumps({"metadata": {"participants": players}, "info": {
            "queue_id": 1100, "participants": [{"puuid": p} for p in players]}})
        conn.execute("INSERT INTO matches VALUES ('game', 'na1', 500000, 'Calendar Version 19.2.0', "
                     "19, 1100, ?, 650)", (raw,))
        conn.executemany("INSERT INTO players VALUES (?, ?, 'CHALLENGER', 100, ?)", [
            ("early", "na1", 450), ("ladder", "na1", 610), ("late", "na1", 700),
            ("other_region", "sg2", 610),
        ])
        for mixed in (False, True):
            if mixed:
                conn.execute("INSERT INTO matches VALUES ('old', 'na1', 50000, 'Calendar Version 18.7.0', "
                             "18, 1100, '{}', 100)")
            for platform in (None, "na1"):
                with self.subTest(mixed=mixed, platform=platform):
                    scope = {"platform": platform, "tiers": ["CHALLENGER"]}
                    filters, tiers, last = slice_scope(conn, scope, "19.2", 19)
                    self.assertEqual(tiers, {"CHALLENGER": 1})
                    self.assertEqual(last, 500)
                    self.assertEqual(list(iter_participants(conn, **filters)), [{"puuid": "ladder"}])
        all_ranks, _, _ = slice_scope(conn, {}, "19.2", 19)
        self.assertEqual(len(list(iter_participants(conn, **all_ranks))), 4)

    def test_ranked_build_and_population_use_the_selected_set(self):
        conn = open_db(":memory:")
        self.addCleanup(conn.close)
        raw = json.dumps({"metadata": {"participants": ["old", "new"]}})
        conn.executemany("INSERT INTO matches VALUES (?,?,?,?,?,?,?,?)", [
            ("old", "na1", 100000, "Version 16.16.1", 17, 1100, raw, 101),
            ("new", "na1", 200000, "TFT Unreal Version ?.?.?.?", 18, 1100, raw, 201),
            ("normal", "na1", 210000, "Version 99.1.1", 19, 1090, raw, 211),
        ])
        conn.executemany("INSERT INTO players VALUES (?,?,?,?,?)", [
            ("old", "na1", "CHALLENGER", 200, 101),
            ("new", "na1", "PLATINUM", 12, 201),
        ])
        self.assertEqual(current_set(conn, min_matches=1), 18)
        self.assertIsNone(current_patch(conn, tft_set=18))
        self.assertEqual(current_patch(conn, tft_set=17), "16.16")
        _, tiers, last = slice_scope(conn, {}, None, 18)
        self.assertEqual(tiers, {"PLATINUM": 1})
        self.assertEqual(last, 200)
        filters, _, _ = slice_scope(conn, {"tiers": ["CHALLENGER"]}, None, 18)
        self.assertEqual(filters["puuid_filter"], set())

    def test_fallback_completes_its_budget_without_duplicate_seeds(self):
        client = Mock()
        client.apex_league.return_value = {"entries": []}

        def entries(_, tier, division, page):
            if division != "I" or page != 1:
                return []
            ids = {"EMERALD": ["a"], "PLATINUM": ["a", "b", "c", "d"]}.get(tier, [])
            return [{"puuid": uid} for uid in ids]

        client.league_entries.side_effect = entries
        players = collect_ladder_puuids(client, "sg2", ["challenger"], 3)
        self.assertEqual(players, [("a", "EMERALD", 0), ("b", "PLATINUM", 0),
                                   ("c", "PLATINUM", 0)])

    def test_absent_roster_does_not_fall_back_to_another_set(self):
        raw = {"setData": [{"number": 17, "mutator": "TFTSet17"}]}
        self.assertEqual(live_set(raw, 18), {})
