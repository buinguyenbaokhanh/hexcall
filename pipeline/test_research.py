"""No network. Exercise the actual ingestion workers and the encrypted handoff."""
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
import json
import os
import secrets
import sqlite3
import threading
import time
import unittest

from aggregate import build_stats
from ingest import open_db
import research as r
import research_archive as vault


class ResearchTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "tft-research.db"
        self.now = int(time.time())
        self.enterContext(patch.dict(os.environ, {"RESEARCH_ARCHIVE_KEY": secrets.token_hex(32)}))
        self.clients = []
        self.enterContext(patch.object(r, "RiotTFTClient", side_effect=self.client))

    def sample(self, platform, mid):
        return {"metadata": {"match_id": mid, "participants": ["private-player"]},
                "info": {"game_datetime": (self.now - 30)*1000, "queue_id": 1100,
                         "game_version": "Version 19.2.0", "tft_set_number": 19,
                         "participants": [
                             {"puuid": "private-player", "riotIdGameName": "hidden",
                              "placement": i, "level": 7, "companion": "private-data",
                              "units": [{"character_id": "DA_Ashe19", "tier": 2,
                                         "itemNames": ["DA_BlueBuff"], "private": "hidden"}],
                              "traits": [{"name": "Beach Pop", "num_units": 3, "tier_current": 1,
                                          "identity": "hidden"}]}
                             for i in range(1, 9)]}}

    def client(self, limiter):
        api = Mock()
        api.budget = limiter
        api.apex_league.side_effect = lambda p, t: {"entries": [{"puuid": "private-" + p + t}]}
        api.match_ids.side_effect = lambda p, uid, **kw: ["original-" + p, "original-" + p]
        api.match.side_effect = self.sample
        self.clients.append(api)
        return api

    def test_four_independent_streams_rotation_checkpoints_and_no_identity_fields(self):
        barrier = threading.Barrier(4, timeout=6)
        original = r.seeds
        local = threading.local()

        def together(*args):
            if not getattr(local, "started", False):
                local.started = True
                barrier.wait()
            return original(*args)
        with patch.object(r, "seeds", side_effect=together):
            counts, requests, totals = r.collect(self.db, minutes=1)
        self.assertEqual(set(requests), {"americas", "europe", "asia", "sea"})
        self.assertEqual(len({id(c.budget) for c in self.clients}), 4)
        self.assertEqual(len(totals), 9)
        self.assertEqual(set(totals.values()), {(1, 8)})
        for client in self.clients:
            platforms = [call.args[0] for call in client.match_ids.call_args_list]
            self.assertEqual(len({r.PLATFORM_TO_REGION[p] for p in platforms}), 1)
            self.assertEqual(platforms, list(dict.fromkeys(platforms))*3)
            client.session.close.assert_called_once()
        self.assertTrue(all(c.ranked == 1 and c.duplicates == 5 for c in counts.values()))
        self.assertIn("72 placed boards", r.report(counts, requests, totals))
        with closing(sqlite3.connect(self.db)) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM players").fetchone()[0], 0)
            self.assertEqual(build_stats(conn)["sample_size"], 72)
            raw = json.loads(conn.execute("SELECT raw FROM matches LIMIT 1").fetchone()[0])
            unit = raw["info"]["participants"][0]["units"][0]
            self.assertEqual(unit["itemNames"], ["DA_BlueBuff"])
        for forbidden in (b"puuid\":", b"private-", b"hidden", b"original-"):
            self.assertNotIn(forbidden, self.db.read_bytes())
        archive = self.db.with_suffix(".hxenc")
        vault.seal(self.db, archive)
        restored = self.db.with_name("restored.db")
        vault.restore(restored, archive)
        new, _, again = r.collect(restored)
        self.assertEqual(again, totals)
        self.assertEqual(sum(c.lookups for c in new.values()), 0)

    def test_rotation_resumes_new_tier_after_deadline_and_failures_are_isolated(self):
        def stop(p, uid, **kw):
            if p == "br1":
                raise RuntimeError("private-id")
            if uid.endswith("grandmaster"):
                raise r.BudgetExhausted()
            return ["first"]
        create = self.client
        def limited(limiter):
            c = create(limiter)
            c.match_ids.side_effect = stop
            return c
        with patch.object(r, "RiotTFTClient", side_effect=limited), self.assertLogs("research", "WARNING") as logs:
            counts, _, _ = r.collect(self.db, ["br1", "na1"])
        self.assertTrue(counts["br1"].failed)
        self.assertEqual(counts["na1"].boards, 8)
        self.assertNotIn("private-id", str(logs.output))
        r.collect(self.db, ["na1"])
        self.assertTrue(self.clients[-1].match_ids.call_args_list[0].args[1].endswith("grandmaster"))

    def test_only_actual_placed_ranked_boards_in_rolling_window(self):
        def fetch(p, mid):
            match = self.sample(p, mid)
            info = match["info"]
            if mid == "normal":
                info["queue_id"] = 1090
            if mid == "old":
                info["game_datetime"] -= r.WINDOW*1000
            if mid == "missing":
                return None
            info["participants"][0]["placement"] = 0
            return match
        api = self.client(None)
        api.match_ids.side_effect = None
        api.match_ids.return_value = ["normal", "old", "ranked", "missing"]
        api.match.side_effect = fetch
        with patch.object(r, "RiotTFTClient", new=Mock(return_value=api)):
            counts, _, window = r.collect(self.db, ["kr"])
            self.assertEqual(window, {"kr": (1, 7)})
            self.assertEqual(counts["kr"].lookups, 4)
            again, _, _ = r.collect(self.db, ["kr"])
            self.assertEqual(again["kr"].lookups, 1)
        self.assertEqual(r.coverage(self.db, self.now+r.WINDOW), {})
        self.assertEqual(r.prepare(self.db, self.now+r.RETENTION+30), set())
        with closing(sqlite3.connect(self.db)) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0], 0)

    def test_rejects_other_database_and_unsafe_duration(self):
        with closing(open_db(self.db)) as conn:
            conn.execute("INSERT INTO crawl_state VALUES ('keep','yes')")
            conn.commit()
        with self.assertRaises(ValueError):
            r.collect(self.db, ["kr"])
        with self.assertRaises(ValueError):
            r.collect(self.db, ["kr"], minutes=101)
        with closing(sqlite3.connect(self.db)) as conn:
            self.assertEqual(conn.execute("SELECT * FROM crawl_state").fetchall(), [("keep", "yes")])
        self.assertFalse(self.clients)
