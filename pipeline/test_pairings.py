"""Co-occurrence statistics use one player's final board as the sample."""
import json
import unittest

from aggregate import build_stats
from ingest import open_db
from publish import build_slice


class PairingTests(unittest.TestCase):
    def setUp(self):
        self.conn = open_db(":memory:")
        self.addCleanup(self.conn.close)

    def match(self, *players, platform="sg2", queue=1100):
        raw = json.dumps({"info": {"queue_id": queue, "participants": players}})
        self.conn.execute(
            "INSERT INTO matches VALUES (?, ?, 0, 'Calendar Version 19.1.0', 19, ?, ?, 0)",
            (str(self.conn.total_changes), platform, queue, raw))

    def test_all_categories_count_once_per_board_and_firsts_only(self):
        for i in range(80):
            board = {
                "placement": 1 if i < 10 else 4,
                "units": [
                    {"character_id": "carry", "itemNames": ["bow", "bow"]},
                    {"character_id": "tank", "itemNames": ["vest", "bow"]},
                ],
                "traits": [
                    {"name": "active", "tier_current": 1, "num_units": 2 if i < 40 else 3},
                    {"name": "secondary", "tier_current": 1, "num_units": 2},
                    {"name": "inactive", "tier_current": 0, "num_units": 1},
                ],
                "augments": ["roll", "TFT_Augment_LegendPoro", "econ", "roll"],
            }
            opponent = {"placement": 2, "units": [{"character_id": "other", "itemNames": ["rod"]}]}
            self.match(board, opponent)
        self.match(board, platform="na1")
        self.match(board, queue=1090)

        stats = build_slice(self.conn, {"id": "sg2-all", "label": "SG", "platform": "sg2"},
                            "19.1", 19)
        pairs = stats["pairings"]
        groups = {"items": ["bow", "vest"], "traits": ["active", "secondary"],
                  "augments": ["econ", "roll"]}
        self.assertIn("rod", stats["items"])
        for source, ids in groups.items():
            self.assertCountEqual(pairs[source], ids)
            for key in ids:
                for target, partners in groups.items():
                    expected = [{"id": other, "n": 80, "win_rate": 0.125}
                                for other in partners if other != key]
                    self.assertEqual(pairs[source][key][target], expected)

    def test_most_frequent_three_by_group_and_no_missing_augment_inference(self):
        for i in range(100):
            items = ["base", "common", "b", "a"] if i < 80 else ["base", "common"]
            if i < 60:
                items.append("rare")
            # The rarest partner has the highest win rate.
            self.match({"placement": 1 if i < 30 else 6,
                        "units": [{"character_id": "unit", "itemNames": items}]})
        pairs = build_stats(self.conn)["pairings"]
        self.assertEqual(pairs["items"]["base"], {"items": [
            {"id": "common", "n": 100, "win_rate": 0.3},
            {"id": "a", "n": 80, "win_rate": 0.375},
            {"id": "b", "n": 80, "win_rate": 0.375},
        ]})
        self.assertEqual(pairs["augments"], {})

    def test_pair_and_individual_thresholds(self):
        for i in range(80):
            # "thin" is published independently but shares just 24 boards.
            # "unlisted" has 25 joint boards but misses the item threshold.
            items = [name for name, present in (
                ("base", i < 40), ("thin", i >= 16), ("enough", i >= 15),
                ("unlisted", i < 25)) if present]
            self.match({"placement": 2, "units": [{"character_id": "unit", "itemNames": items}]})
        stats = build_stats(self.conn)
        self.assertIn("thin", stats["items"])
        self.assertNotIn("unlisted", stats["items"])
        self.assertEqual(stats["pairings"]["items"]["base"]["items"],
                         [{"id": "enough", "n": 25, "win_rate": 0.0}])
