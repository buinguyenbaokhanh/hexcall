"""Cache-only migration of a published sample with truncated item evidence."""
import hashlib
import json
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from ingest import open_db
from publish import build_slice
from refresh_pairings import refresh


class AdvisorBackfillTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        self.db = self.data / "test.db"
        self.index = self.data / "manifest.json"
        self.path = self.data / "global-all.json"
        with closing(open_db(self.db)) as conn:
            for i in range(225):
                board = {"placement": 3, "level": 3, "units": [
                    {"character_id": "carry", "rarity": 5, "itemNames": ["BlueBuff"]},
                    {"character_id": "yorick", "itemNames": ["BrambleVest"]},
                    {"character_id": f"tank{i % 9}", "itemNames": ["BrambleVest"]},
                ]}
                raw = json.dumps({"info": {"participants": [board]}})
                conn.execute("INSERT INTO matches VALUES (?, 'sg2', 100000, 'Version 19.1.0', 19, 1100, ?, 110)",
                             (str(i), raw))
            conn.commit()
            self.stats = build_slice(conn, {"id": "global-all", "label": "All"}, "19.1", 19)

        # Recreate the old shape with pairings already present. Copy counts
        # and the full holder list were unavailable in this snapshot.
        for item in self.stats["items"].values():
            del item["copies"]
        del self.stats["item_holders"]["BrambleVest"][8:]
        self.comp = self.stats["comps"]["NoTraits :: carry"]
        self.comp.update(item_uses={}, lineup_ids=["carry", "yorick", "tank0"])
        self.path.write_text(json.dumps(self.stats))
        self.index.write_text(json.dumps({"patch": "19.1", "tft_set": 19, "slices": [
            {"id": "global-all", "sample_size": 225, "last_match_at": 100},
        ]}))

    def test_refresh_adds_evidence_once_and_preserves_existing_pairings_and_lineup(self):
        refresh(self.db, self.data)
        content = self.path.read_bytes()
        updated = json.loads(content)
        self.assertEqual(updated["pairings"], self.stats["pairings"])
        self.assertEqual(updated["generated_at"], self.stats["generated_at"])
        vest = updated["items"]["BrambleVest"]
        self.assertEqual((vest["n"], vest["copies"]), (225, 450))
        self.assertEqual(len(updated["item_holders"]["BrambleVest"]), 10)
        comp = updated["comps"]["NoTraits :: carry"]
        self.assertEqual(comp["lineup_ids"], self.comp["lineup_ids"])
        uses = comp["item_uses"]["BrambleVest"]
        self.assertEqual(uses["n"], 450)
        self.assertEqual(len(uses["holders"]), 10)
        self.assertIn({"id": "yorick", "n": 225, "avg": 3, "share": 0.5}, uses["holders"])
        part = json.loads(self.index.read_bytes())["slices"][0]
        self.assertEqual(part["etag"], hashlib.sha256(content).hexdigest()[:16])
        with patch("refresh_pairings._write") as write:
            refresh(self.db, self.data)
            write.assert_not_called()

    def test_mismatched_comp_blocks_evidence_backfill(self):
        self.comp["n"] -= 1
        self.path.write_text(json.dumps(self.stats))
        before = (self.index.read_bytes(), self.path.read_bytes())
        refresh(self.db, self.data)
        self.assertEqual(before, (self.index.read_bytes(), self.path.read_bytes()))
