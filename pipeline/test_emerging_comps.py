"""Limited samples may appear in discovery, but never as ranked comps."""
import json
import sqlite3
import unittest

from aggregate import build_stats


class EmergingCompTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE matches (platform TEXT, game_version TEXT, raw TEXT)")

    def boards(self, carry, count, patch="19.2", platform="na1"):
        player = {
            "placement": 1, "augments": ["Augment"],
            "traits": [{"name": "Trait", "tier_current": 1, "num_units": 3}],
            "units": [{"character_id": carry}],
        }
        raw = json.dumps({"info": {"queue_id": 1100, "participants": [player]}})
        self.db.executemany("INSERT INTO matches VALUES (?, ?, ?)", [(platform, patch, raw)] * count)

    def test_discovery_publishes_only_counts_and_promotes_at_200(self):
        for carry, count in [("A", 49), ("B", 50), ("C", 199), ("D", 200)]:
            self.boards(carry, count)
        stats = build_stats(self.db)
        self.assertEqual(stats["min_comp_boards"], 200)
        self.assertEqual(stats["emerging_comps"], {"Trait :: B": {"n": 50}, "Trait :: C": {"n": 199}})
        self.assertEqual(set(stats["comps"]), {"Trait :: D"})
        self.assertEqual(set(stats["comp_shapes"]), {"Trait :: D"})
        self.assertEqual(set(stats["champion_comps"]), {"D"})
        self.assertEqual([p["comp"] for p in stats["augment_comp_pairs"]], ["Trait :: D"])

        self.boards("C", 1)
        stats = build_stats(self.db)
        self.assertNotIn("Trait :: C", stats["emerging_comps"])
        self.assertEqual(stats["comps"]["Trait :: C"]["n"], 200)

    def test_counts_follow_the_ranked_sample(self):
        self.boards("A", 199)
        self.boards("A", 1, patch="19.1")
        self.boards("A", 1, platform="kr")
        stats = build_stats(self.db, game_version_like="19.2", platform="na1")
        self.assertEqual(stats["emerging_comps"], {"Trait :: A": {"n": 199}})
        self.assertFalse(stats["comps"])
