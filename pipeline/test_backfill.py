"""Keep patch backfills small, deduplicated and separate from apex ranks."""
import unittest
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import scheduler
from ingest import crawl, open_db
from publish import MIN_PATCH_MATCHES


class BackfillTests(unittest.TestCase):
    midnight = int(datetime(2026, 12, 17, tzinfo=timezone.utc).timestamp())

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "data.db"
        self.limiters = {"na1": object(), "euw1": object(), "sg2": object()}

    def seed(self, when, n):
        with closing(open_db(self.db)) as conn:
            conn.executemany("INSERT INTO matches VALUES (?, 'na1', ?, NULL, 19, 1100, '{}', 0)",
                             [(f"{when}_{i}", when * 1000) for i in range(n)])
            conn.commit()

    def run_pass(self, now, deadline=20):
        with patch("scheduler.time.time", return_value=now), \
                patch("scheduler.time.monotonic", return_value=10), \
                patch("scheduler.crawl", side_effect=[100, 494, 494]) as collect:
            scheduler.supplement_patch(self.db, scheduler.PATCH_CALENDAR, self.limiters, 3, 100, 20, deadline)
            return collect.call_args_list

    def test_no_cold_start_rollout_timeout_or_mature_patch_backfill(self):
        day = self.midnight
        self.seed(day + 60, 254)
        self.assertFalse(self.run_pass(day + 500))
        self.seed(day - 4 * 86400, MIN_PATCH_MATCHES)
        self.seed(day - 600, 2000)  # rollout games do not count
        self.assertFalse(self.run_pass(day - 5))
        self.assertFalse(self.run_pass(day + 500, deadline=9))
        calls = self.run_pass(day + 500)
        self.assertEqual(len(calls), 3)
        self.assertEqual([entry.kwargs["max_new"] for entry in calls], [363, 494, 494])
        self.assertEqual(calls[-1].args[0], "na1")
        for entry in calls:
            self.assertEqual(entry.args[1:5], (["master"], 500, 8, 3))
            self.assertIs(entry.kwargs["limiter"], self.limiters[entry.args[0]])
            self.assertEqual(entry.kwargs["min_start"], day)
            self.assertFalse(entry.kwargs["allow_fallback"])
        self.seed(day + 120, MIN_PATCH_MATCHES - 254)
        self.assertFalse(self.run_pass(day + 500))

    @patch("ingest.RiotTFTClient")
    def test_limits_apply_to_lookups_and_known_games_cost_nothing(self, client):
        self.seed(self.midnight, 1)
        api = client.return_value
        api.apex_league.return_value = {"entries": [{"puuid": "a"}, {"puuid": "b"}]}
        api.match_ids.return_value = [f"{self.midnight}_0", "new", "new", "missing", "later"]
        api.match.side_effect = [{"info": {"queue_id": 1100, "tft_set_number": 19}}, None]
        with patch("ingest.time.time", return_value=self.midnight + 500):
            crawl("na1", ["master"], 100, 8, 3, self.db, min_start=self.midnight, max_new=2,
                  allow_fallback=False)
        api.match_ids.assert_called_once_with("na1", "a", count=8, start_time=self.midnight)
        self.assertEqual([args.args[1] for args in api.match.call_args_list], ["new", "missing"])
        with closing(open_db(self.db)) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0], 2)
            self.assertEqual(conn.execute("SELECT DISTINCT tier FROM players").fetchall(), [("MASTER",)])
        api.apex_league.return_value = {"entries": []}
        crawl("na1", ["master"], 100, 8, 3, self.db, allow_fallback=False)
        api.league_entries.assert_not_called()

    @patch("scheduler.load_state", return_value={})
    @patch("scheduler.save_state")
    @patch("patch_schedule.update_schedule", return_value={})
    @patch("scheduler.publish", return_value=Path("build"))
    @patch("scheduler.crawl")
    @patch("scheduler.supplement_patch")
    def test_backfill_uses_only_healthy_regions_and_standard_schedule(self, extra, primary, publish, *_):
        self.seed(self.midnight, 1)
        primary.side_effect = [None, RuntimeError("unavailable"), None]
        args = ["na1", "sg2"], ["challenger", "grandmaster"], 100, 20, 3, str(self.db), None, None
        with self.assertLogs("scheduler", level="ERROR"):
            self.assertEqual(scheduler.cycle(*args, refresh_calendar=True), 1)
        self.assertEqual(extra.call_args.args[2], {"na1": primary.call_args_list[0].kwargs["limiter"]})
        scheduler.cycle(["na1"], ["challenger"], *args[2:], refresh_calendar=True)
        extra.assert_called_once()
        self.assertEqual(publish.call_count, 2)
