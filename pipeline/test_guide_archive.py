"""Previous guides follow public patch boundaries independently of rankings."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from guide_archive import ARCHIVE, stage


def put(path, obj):
    path.write_text(json.dumps(obj), encoding="utf-8")


class GuideArchiveTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.old, self.new = Path(tmp.name) / "old", Path(tmp.name) / "new"
        for directory in (self.old, self.new):
            directory.mkdir()
        self.source = {"tft_set": 19, "patch": "19.9", "slices": [
            {"id": "sg2-all", "sample_size": 7000, "label": "SG"},
            {"id": "global-all", "sample_size": 20000, "label": "Global"},
        ]}
        self.target = {"tft_set": 19, "patch": "19.10", "slices": []}
        put(self.old / "manifest.json", self.source)
        put(self.new / "manifest.json", self.target)
        comp = {
            "n": 325, "win_rate": 0.4, "lineup_ids": ["B", "C"], "lineup_level": 2,
            "lineup_code": "sample", "team_code": "common",
            "board": [{"id": "A", "items": ["x"]}, {"id": "B", "items": ["y"]}],
        }
        data = {"tft_set": 19, "patch": "19.9", "champion_names": {"C": "Champ C"},
                "comp_shapes": {"one": {"carry": "B"}}, "comp_names": {"one": "Example"}}
        put(self.old / "global-all.json", {**data, "slice_id": "global-all", "comps": {"one": comp}})
        put(self.old / "sg2-all.json", {**data, "slice_id": "sg2-all", "comps": {
            "one": {**comp, "n": 210}, "two": {**comp, "lineup_code": None}, "empty": {},
        }})

    def test_rollover_prefers_global_and_keeps_regional_uniques_and_exact_roster(self):
        stage(self.old, self.new)
        archive = json.loads((self.new / ARCHIVE).read_bytes())
        self.assertEqual(archive["patch_label"], "19.9")
        self.assertEqual(set(archive["guides"]), {"one", "two"})
        self.assertEqual(archive["guides"]["one"], {
            "name": "Example", "sample": "Global", "n": 325, "level": 2,
            "carry": "B", "code": "sample", "units": [
                {"id": "B", "name": "B", "items": ["y"]},
                {"id": "C", "name": "Champ C", "items": []},
            ],
        })
        self.assertEqual(archive["guides"]["two"]["sample"], "SG")
        self.assertIsNone(archive["guides"]["two"]["code"])
        self.assertEqual(json.loads((self.new / "manifest.json").read_bytes()),
                         {**self.target, "previous_patch": "19.9"})

    def test_same_patch_keeps_archive_across_refreshes(self):
        stage(self.old, self.new)
        refresh = self.new.parent / "refresh"
        refresh.mkdir()
        put(refresh / "manifest.json", self.target)
        stage(self.new, refresh)
        self.assertEqual((refresh / ARCHIVE).read_bytes(), (self.new / ARCHIVE).read_bytes())
        self.assertEqual(json.loads((refresh / "manifest.json").read_bytes())["previous_patch"], "19.9")

    def test_no_archive_on_set_change_demo_rollback_or_same_display_patch(self):
        for changes in ({"tft_set": 20}, {"is_synthetic": True}, {"patch": "19.7"},
                        {"patch_label": "19.9"}):
            with self.subTest(changes=changes):
                put(self.new / "manifest.json", {**self.target, **changes, "previous_patch": "stale"})
                put(self.new / ARCHIVE, {})
                stage(self.old, self.new)
                self.assertFalse((self.new / ARCHIVE).exists())
                self.assertNotIn("previous_patch", json.loads((self.new / "manifest.json").read_bytes()))

    def test_inconsistent_previous_snapshot_does_not_gain_a_new_patch_label(self):
        put(self.old / "global-all.json", {"slice_id": "global-all", "tft_set": 19, "patch": "19.1"})
        with self.assertRaisesRegex(ValueError, "mismatched sample"):
            stage(self.old, self.new)
        self.assertFalse((self.new / ARCHIVE).exists())
