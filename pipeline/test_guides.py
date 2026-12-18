"""Offline checks for the comp chooser, item planner and guide summaries."""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from providers import RiotDerivedSource
from publish import guide_summary, name_comps


class GuideSummaryTests(unittest.TestCase):
    def test_baron_tie_breaker_respects_both_slots(self):
        from comp_detail import _example_lineup
        baron = "DA_BaronNashor19"
        team = [baron, "a", "b", "c", "d", "e", "f", "g"]
        def board(ids):
            return {"level": 9, "units": [{"character_id": cid} for cid in ids]}

        exact, extra = board(team), board(team + ["h"])
        self.assertEqual(_example_lineup([extra, exact], None)["units"], sorted(team))
        # Extra team size is possible. The most common actual roster still wins.
        self.assertEqual(_example_lineup([extra, exact, extra], None)["units"], sorted(team + ["h"]))

    def test_sample_order_and_reported_item_holders_are_preserved(self):
        holder = {"id": "alune", "n": 179, "share": 0.7991, "avg": 3.94}
        base = {
            "lineup": {"units": ["ekko", "alune", "ekko"], "level": 3},
            "units": [{"id": "baron", "builds": [{"items": ["blue"]}]}],
            "top_items": [
                {"id": "blue", "n": 224, "avg": 3.94,
                 "holders": [dict(holder, name="Alune", icon="portrait.png")]},
                {"id": "gloves", "n": 42, "avg": 4.38, "holders": []},
            ],
        }
        summary = guide_summary(base, {})
        self.assertEqual(summary["lineup_ids"], ["ekko", "alune", "ekko"])
        self.assertEqual(summary["lineup_level"], 3)
        self.assertEqual(summary["item_uses"], {
            "blue": {"n": 224, "avg": 3.94, "holders": [holder]},
            "gloves": {"n": 42, "avg": 4.38, "holders": []},
        })

    def test_count_share_uses_the_specific_count_and_requires_a_reported_row(self):
        base = {
            "lineup": None,
            "traits": [
                {"name": "other", "levels": [{"units": 6, "n": 50, "pct": 0.17}]},
                {"name": "kda", "display": "K/DA", "units": 6, "pct": 0.983, "levels": [
                    {"units": 5, "n": 64, "pct": 0.2184},
                    {"units": 6, "n": 101, "pct": 0.3447},
                ]},
            ],
        }
        summary = guide_summary(base, {"traits": [("kda", 6)]})
        self.assertEqual(summary["main_trait"],
                         {"id": "kda", "name": "K/DA", "units": 6, "n": 101, "share": 0.3447})
        self.assertEqual(guide_summary(base, {"traits": [("kda", 8)]}), {"item_uses": {}})

    def test_family_labels_omit_counts_and_preserve_overrides_and_lookup(self):
        resolver = SimpleNamespace(trait=str.upper, champion=str.title)
        shape = {"traits": [("k/da", 15), ("jazz", 2)], "carry": "sona"}
        self.assertEqual(name_comps({"a": shape}, {}, resolver), {"a": "K/DA Sona"})
        names = name_comps({"a": shape, "b": shape, "c": shape}, {"b": "K/DA Sona"}, resolver)
        self.assertEqual(names["b"], "K/DA Sona")
        self.assertEqual(names["a"], "K/DA Sona (JAZZ)")
        self.assertEqual(len(set(names.values())), 3)
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "stats.json"
            path.write_text(json.dumps({"comp_names": names, "comps": {"a": {"avg_placement": 4}}}))
            self.assertEqual(RiotDerivedSource(path).comps()[0]["name"], names["a"])


class CompEvidenceTests(unittest.TestCase):
    def test_published_advisor_keeps_qualifying_items_and_holders_beyond_guide_limits(self):
        from unittest.mock import patch
        from ingest import open_db
        from publish import publish

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            db = root / "test.db"
            conn = open_db(db)
            for i in range(270):
                # 20 more frequent items, then 25 copies of Bramble Vest.
                units = [
                    {"character_id": "carry", "rarity": 5, "itemNames": ["focus"]},
                    {"character_id": f"tank{i % 9}", "itemNames": ["shared"]},
                    {"character_id": "a", "itemNames": [f"item{i % 9}"]},
                    {"character_id": "b", "itemNames": [f"item{9 + i % 9}"]},
                    {"character_id": "yorick", "itemNames": ["BrambleVest"] if i < 25 else []},
                    {"character_id": "flex", "itemNames": ["rare"] if i < 24 else []},
                ]
                if i < 11:
                    units.append({"character_id": "below_floor", "itemNames": ["shared"]})
                board = {"placement": 3, "level": 6, "units": units, "augments": ["aug"]}
                # A different comp's copies should appear only in its own evidence.
                other = {"placement": 5, "level": 1, "units": [
                    {"character_id": "other", "itemNames": ["BrambleVest", "BrambleVest"]},
                ]}
                raw = json.dumps({"info": {"queue_id": 1100, "participants": [board, other]}})
                conn.execute("INSERT INTO matches VALUES (?, 'sg2', 0, 'Version 19.1.0', 19, 1100, ?, 0)",
                             (str(i), raw))
            conn.commit()
            conn.close()
            with patch.multiple("publish", PUBLIC_DIR=root, BUILD_DIR=root / "builds",
                                CURRENT=root / "current", MIN_SAMPLE_TO_PUBLISH=1, MIN_COMPS_TO_PUBLISH=1,
                                SLICES=[{"id": "all", "label": "All"}]), \
                    patch("static_data.load_all", side_effect=OSError("offline")), \
                    patch("publish.team_planner_codes", return_value={}):
                out = publish(str(db), tft_set=19, patch="19.1")
            stats = json.loads((out / "all.json").read_text())
            sig = "NoTraits :: carry"
            doc = json.loads((out / "comps" / "all" / (stats["comp_slugs"][sig] + ".json")).read_text())

        uses = stats["comps"][sig]["item_uses"]
        self.assertEqual(uses["BrambleVest"], {"n": 25, "avg": 3.0, "holders": [
            {"id": "yorick", "n": 25, "avg": 3.0, "share": 1.0}]})
        self.assertNotIn("rare", uses)
        self.assertEqual(len(uses["shared"]["holders"]), 9)
        self.assertEqual(uses["shared"]["holders"][0]["share"], round(30 / 281, 4))
        for guide in (doc["base"], doc["by_augment"]["aug"]):
            self.assertNotIn("item_uses", guide)
            shown = {item["id"]: item for item in guide["top_items"]}
            self.assertEqual(len(shown), 20)
            self.assertEqual(len(shown["shared"]["holders"]), 6)
            self.assertNotIn("BrambleVest", shown)

        self.assertEqual(len(stats["item_holders"]["shared"]), 9)
        self.assertEqual(stats["item_holders"]["shared"][0]["share"], round(30 / 281, 4))
        vest = stats["items"]["BrambleVest"]
        self.assertEqual((vest["n"], vest["copies"]), (295, 565))
        self.assertEqual(vest["play_rate"], round(295 / 540, 4))
        self.assertEqual(stats["item_holders"]["BrambleVest"][1]["share"], round(540 / 565, 4))

    def test_summary_preserves_counts_and_suppressed_levels_stay_in_total(self):
        from unittest.mock import patch
        from aggregate import build_stats
        from comp_detail import _detail_from

        boards = [{"placement": i % 8 + 1, "level": 8 if i < 5 else 9,
                   "units": [{"character_id": "carry"}]} for i in range(200)]
        with patch("aggregate.iter_lobbies", return_value=[[board] for board in boards]):
            summary = next(iter(build_stats(None)["comps"].values()))
        detail = _detail_from(boards)
        self.assertEqual(summary["wins"], 25)
        self.assertEqual(summary["top4"], 100)
        self.assertEqual(summary["n"], detail["boards"])
        self.assertEqual(len(detail["level_curve"]), 1)
        level = detail["level_curve"][0]
        self.assertEqual((level["level"], level["n"], level["pct"]), (9, 195, .975))
