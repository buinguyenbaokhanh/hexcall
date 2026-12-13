"""Offline checks for the comp chooser, item planner and guide summaries."""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from providers import RiotDerivedSource
from publish import guide_summary, name_comps


class GuideSummaryTests(unittest.TestCase):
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
