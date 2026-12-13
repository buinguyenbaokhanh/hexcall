import hashlib
import json
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from ingest import open_db
from publish import build_slice
from refresh_pairings import refresh


class RefreshPairingsTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        self.db = self.data / "test.db"
        self.index = self.data / "manifest.json"
        raw = json.dumps({"info": {"participants": [
            {"placement": place, "units": [{"character_id": "carry", "itemNames": ["glove"]}],
             "traits": [{"name": "active", "num_units": 2, "tier_current": 1}]}
            for place in range(1, 9)]}})
        slices = []
        with closing(open_db(self.db)) as conn:
            conn.executemany("INSERT INTO matches VALUES (?, 'sg2', 100000, 'Version 19.1.0', 19, 1100, ?, 110)",
                             [(i, raw) for i in range(6)])
            conn.commit()
            for sid in ("global-all", "sg2-all"):
                stats = build_slice(conn, {"id": sid, "label": sid}, "19.1", 19)
                del stats["pairings"]
                (self.data / f"{sid}.json").write_text(json.dumps(stats))
                slices.append({"id": sid, "last_match_at": 100, "sample_size": 48})
        self.index.write_text(json.dumps({"tft_set": 19, "patch": "19.1", "slices": slices}))

    def test_only_pairs_and_slice_metadata_change(self):
        path = self.data / "global-all.json"
        before = json.loads(path.read_bytes())
        refresh(self.db, self.data)
        content = path.read_bytes()
        after = json.loads(content)
        self.assertEqual(after.pop("pairings")["items"]["glove"]["traits"],
                         [{"id": "active", "n": 48, "win_rate": 0.125}])
        self.assertEqual(before, after)
        part = json.loads(self.index.read_bytes())["slices"][0]
        self.assertEqual(part["etag"], hashlib.sha256(content).hexdigest()[:16])
        self.assertEqual(part["bytes"], len(content))
        self.assertGreater(part["gzip_bytes"], 0)
        self.assertFalse(list(self.data.glob("*.gz")))

    def test_one_stale_region_prevents_all_writes(self):
        path = self.data / "sg2-all.json"
        stats = json.loads(path.read_bytes())
        stats["traits"]["active"][0]["n"] -= 1
        path.write_text(json.dumps(stats))
        before = {p: p.read_bytes() for p in self.data.glob("*.json")}
        refresh(self.db, self.data)
        self.assertEqual(before, {p: p.read_bytes() for p in self.data.glob("*.json")})
