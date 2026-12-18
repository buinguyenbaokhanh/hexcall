"""Platform coverage follows the boards used in each published slice."""
import json
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from ingest import open_db
from publish import SLICES, build_slice, publish


class PlatformCoverageTests(unittest.TestCase):
    def test_includes_only_matching_patch_queue_and_placed_players(self):
        definitions = {s["id"]: s for s in SLICES}
        self.assertEqual(len(definitions), len(SLICES))
        for server in ("sg2", "na1", "euw1", "kr", "jp1", "vn2", "br1", "tw2", "eun1"):
            self.assertEqual(definitions[server + "-all"]["platform"], server)
        conn = open_db(":memory:")
        self.addCleanup(conn.close)
        for server, queue, version in (("sg2", 1100, "19.2"), ("vn2", 1100, "19.2"),
                                       ("kr", 1100, "19.1"), ("br1", 1090, "19.2")):
            ids = [server + str(i) for i in range(3)]
            participants = [{"puuid": uid, "placement": i} for i, uid in enumerate(ids)]
            raw = json.dumps({"metadata": {"participants": ids},
                              "info": {"queue_id": queue, "participants": participants}})
            conn.execute("INSERT INTO matches VALUES (?, ?, 100000, ?, 19, ?, ?, 110)",
                         (server, server, "Version " + version + ".0", queue, raw))
            tier = "MASTER" if server == "sg2" else "CHALLENGER"
            conn.execute("INSERT INTO players VALUES (?, ?, ?, 0, 105)", (ids[1], server, tier))
        for sid, expected in (("global-all", {"sg2": 2, "vn2": 2}), ("global-apex", {"vn2": 1}),
                              ("sg2-all", {"sg2": 2}), ("vn2-all", {"vn2": 2})):
            with self.subTest(sample=sid):
                stats = build_slice(conn, definitions[sid], "19.2", 19)
                self.assertEqual(stats["population"]["boards_by_platform"], expected)
                self.assertEqual(stats["sample_size"], sum(expected.values()))

    def test_small_platforms_contribute_globally_without_a_separate_pass(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            db = root / "test.db"
            board = {"placement": 1, "level": 1, "units": [{"character_id": "carry"}]}
            raw = json.dumps({"info": {"queue_id": 1100, "participants": [board]}})
            with closing(open_db(db)) as conn:
                conn.executemany("INSERT INTO matches VALUES (?, ?, 100000, 'Version 19.2.0', 19, 1100, ?, 110)",
                                 [(i, "kr" if i < 200 else "sg2", raw) for i in range(201)])
                conn.commit()
            with patch.multiple("publish", PUBLIC_DIR=root, BUILD_DIR=root / "builds",
                                CURRENT=root / "current", MIN_SAMPLE_TO_PUBLISH=200, MIN_COMPS_TO_PUBLISH=1), \
                    patch("publish.build_slice", wraps=build_slice) as build, \
                    patch("static_data.load_all", side_effect=OSError("offline")), \
                    patch("publish.team_planner_codes", return_value={}):
                out = publish(str(db), tft_set=19, patch="19.2")
            self.assertEqual([call.args[1]["id"] for call in build.call_args_list], ["global-all", "kr-all"])
            manifest = json.loads((out / "manifest.json").read_bytes())
            self.assertEqual({s["id"]: s["sample_size"] for s in manifest["slices"]},
                             {"global-all": 201, "kr-all": 200})
