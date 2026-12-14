"""Offline regression tests for coaching scoped to the player's recorded boards."""
import json
import unittest
from unittest.mock import patch

import review
import server


PLAYER = "private-id"
SIG = "Jazz :: Mel"
HELD = ["DA_BlueBuff", "DA_GiantSlayer"]


def match(i, *, queue=1100, mode="standard", version="Version 19.1.200",
          set_no=19, place=6, gold=0, items=HELD, peers=(), last=30, level=8):
    board = {
        "puuid": PLAYER, "level": level, "last_round": last, "placement": place,
        "gold_left": gold,
        "units": [{"character_id": "Mel", "tier": 2, "rarity": 4, "itemNames": items}],
        "traits": [{"name": "Jazz", "tier_current": 1, "num_units": 2}],
    }
    return {
        "metadata": {"match_id": str(i)},
        "info": {"game_datetime": i * 1000, "game_version": version,
                 "tft_set_number": set_no, "queue_id": queue, "tft_game_type": mode,
                 "participants": [board, *peers]},
    }


def build(items, n, avg):
    return {"items": items, "n": n, "avg_placement": avg}


class TestReview(unittest.TestCase):
    def setUp(self):
        resolver = patch.object(review, "_resolver", return_value=None)
        resolver.start()
        self.addCleanup(resolver.stop)
        self.stats = {
            "baseline_placement": 4.5, "patch": "19.1", "tft_set": 19, "slice_id": "global-all",
            "comps": {SIG: {"avg_placement": 4, "n": 500}},
            "item_names": {"DA_BlueBuff": "Blue Buff", "DA_GiantSlayer": "Giant Slayer",
                           "DA_Deathcap": "Deathcap"},
        }

    def analyse(self, games):
        return review.analyse_all(PLAYER, games, self.stats)

    def test_scopes_recent_indices_and_deduplication(self):
        data = self.analyse([
            match(1), match(2, queue=1090), match(3, queue=None),
            match(4, queue=1160, mode=None), match(5, queue=1220, mode="pve"),
            match(6, version="19.2"), match(7, set_no=18), match(8, version=None),
            match(9, place=0), match(10, place=9), match(1),
        ])
        self.assertEqual(data["slice_id"], "global-all")
        self.assertEqual(data["examined"], 8)
        self.assertNotIn(PLAYER, json.dumps(data))
        ranked = data["views"]["1100"]
        self.assertEqual(ranked["recent_indices"], [0, 1, 2, 7])
        self.assertFalse(ranked["field_comparable"])
        self.assertEqual(ranked["field_games"], 1)
        self.assertEqual(data["views"]["all"]["recent_indices"], [0, 1, 2, 5, 6, 7])
        self.assertEqual(data["views"]["all"]["field_games"], 0)
        self.assertEqual(data["views"]["-1"]["recent_indices"], [5])
        self.assertEqual([g["comp_sig"] for g in data["recent"]], [None] * 7 + [SIG])
        self.assertIsNone(data["recent"][0]["patch"])
        for q in ("1160", "1220"):
            view = data["views"][q]
            self.assertFalse(view["lobby_comparable"])
            self.assertFalse(view["plan"] or view["tags"] or view["leaks"])
            self.assertIsNone(data["recent"][view["recent_indices"][0]]["coaching"])

    def test_calendar_patch_needs_matching_set(self):
        with patch("publish.calendar_patch", return_value="19.1"):
            data = self.analyse([match(1, version=None, set_no=18), match(2, version=None)])
        self.assertEqual(data["recent"][0]["patch_source"], "calendar")
        self.assertIsNone(data["recent"][1]["patch"])
        self.assertEqual(data["views"]["1100"]["field_games"], 1)

    def test_single_game_tip_is_not_a_pattern(self):
        data = self.analyse([match(1, gold=25)])
        view = data["views"]["1100"]
        self.assertTrue(view["summary"]["low_sample"])
        self.assertFalse(view["plan"] or view["tags"] or view["axes"])
        tip = data["recent"][0]["coaching"]
        self.assertIn("25 gold", tip["evidence"])
        self.assertTrue(tip["do"] and tip["check"])

    def test_repeat_wins_are_not_treated_as_a_problem(self):
        data = self.analyse([match(i, place=1, gold=45) for i in range(10)])
        view = data["views"]["1100"]
        self.assertFalse(view["plan"])
        self.assertFalse(any(t["id"] == "economy" for t in view["tags"]))
        self.assertFalse(any(t["label"] == "Swingy" for t in view["tags"]))

    def test_priority_goes_to_repeated_observations(self):
        data = self.analyse([match(i, place=8, gold=40, last=20) for i in range(10)])
        plan = data["views"]["1100"]["plan"]
        self.assertEqual(len(plan), 3)
        self.assertEqual(plan[0]["leak"], "gold_hoarding")
        self.assertTrue(all(step["evidence"] and step["do"] and step["check"] for step in plan))

    def test_gold_excludes_wins_and_missing_values(self):
        data = self.analyse([match(1, gold=40), match(2, gold=35), match(3, gold=0),
                             match(4, gold=None), match(5, place=1, gold=80)])
        view = data["views"]["1100"]
        gold = next(row for row in view["leaks"] if row["id"] == "gold_hoarding")
        self.assertIn("2 of 3", gold["metric"])
        self.assertIn("25.0 gold", gold["detail"])
        self.assertEqual(view["plan"][0]["evidence"], gold["metric"])
        self.assertTrue(view["plan"][0]["check"])
        self.assertIn("top four", data["recent"][0]["coaching"]["evidence"])
        self.assertIsNone(data["recent"][1]["gold"])

    def test_components_require_explicit_inventory(self):
        games = [match(i, items=[]) for i in range(5)]
        self.assertNotIn("empty_slots", str(self.analyse(games)))
        loose = ["DA_Component_Bow", "DA_Component_Rod"]
        data = self.analyse(games + [match(5, items=loose), match(6, items=loose)])
        self.assertIn("2 of 7", data["views"]["1100"]["plan"][0]["evidence"])
        self.assertIn("2 single components", data["recent"][0]["coaching"]["evidence"])

    def test_comp_gap_applies_only_to_matching_sample(self):
        data = self.analyse([match(i) for i in range(4)] + [match(4, place=1, version="19.0")])
        view = data["views"]["1100"]
        comp = next(row for row in view["leaks"] if row["id"] == "comp_skill_gap")
        self.assertEqual(comp["table"][0]["gap"], 2)
        self.assertIn("500 boards", comp["detail"])
        self.assertFalse(any(r["id"] == "comp_skill_gap" for r in data["views"]["all"]["leaks"]))

    def test_reference_prioritises_one_swap_and_equal_item_count(self):
        self.stats["unit_items"] = {"Mel": [
            build([*HELD, "DA_Deathcap"], 800, 2.3),
            build(["a", "b"], 500, 3.0),
            build(["DA_BlueBuff", "DA_Deathcap"], 80, 3.8),
            build(HELD[::-1], 45, 4.2),
            build(["DA_BlueBuff", "c"], 2, 1.0),
        ]}
        data = self.analyse([match(i) for i in range(3)])
        view = data["views"]["1100"]
        leak = next(row for row in view["leaks"] if row["id"] == "itemisation")
        self.assertEqual(len(leak["builds"]), 1)
        row = leak["builds"][0]
        self.assertEqual(row["best"], ["Blue Buff", "Deathcap"])
        self.assertEqual((row["best_n"], row["your_n"], row["gap"]), (80, 45, 0.4))
        self.assertIn("Deathcap", view["plan"][0]["do"])
        self.assertIn("Deathcap", data["recent"][0]["coaching"]["do"])

    def test_rare_build_does_not_get_a_made_up_gap(self):
        self.stats["unit_items"] = {"Mel": [build(["DA_BlueBuff", "DA_Deathcap"], 80, 3.8)]}
        data = self.analyse([match(i) for i in range(3)])
        view = data["views"]["1100"]
        leak = next(row for row in view["leaks"] if row["id"] == "itemisation")
        self.assertIsNone(leak["builds"][0]["gap"])
        self.assertFalse(view["plan"])

    def test_close_peers_require_recorded_rounds_and_board_data(self):
        board = match(1)["info"]["participants"][0]
        peers = [dict(board, puuid="one"), dict(board, puuid="two", last_round=31),
                 dict(board, puuid="late", last_round=40, level=10)]
        games = [match(i, peers=peers) for i in range(5)]
        data = self.analyse(games)
        rows = {row["id"]: row for row in data["views"]["1100"]["leaks"]}
        self.assertIn("+0.0", rows["board_strength"]["metric"])
        self.assertIn("+0.00", rows["level_tempo"]["metric"])
        self.assertIn("Backup Carry", data["recent"][0]["coaching"]["title"])
        missing = self.analyse([match(i, peers=peers, last=None) for i in range(5)])
        self.assertNotIn("board_strength", str(missing))
        self.assertNotIn("level_tempo", str(missing))


class TestReviewRoute(unittest.TestCase):
    def setUp(self):
        self.client = server.app.test_client()
        self.enterContext(patch.dict(server.REVIEW_CACHE, clear=True))
        self.enterContext(patch.dict(server._review_hits, clear=True))
        self.enterContext(patch.object(server, "_load", return_value={"baseline_placement": 4.5}))
        self.enterContext(patch("riot_client.RiotTFTClient"))
        self.fetch = self.enterContext(patch.object(review, "fetch_history", return_value=(PLAYER, [])))

    def request(self, **params):
        return self.client.get("/api/review", query_string={"riot_id": "Tester#NA1", **params})

    def test_queue_changes_history_window_but_equivalent_queries_use_cache(self):
        for params in ({}, {"queue": 1100, "count": 20}, {"queue": "all"}, {"queue": "all"},
                       {"queue": 1090}, {"queue": 1090, "count": 30}):
            self.assertEqual(self.request(**params).status_code, 200)
        calls = [(call.kwargs["queue"], call.args[4]) for call in self.fetch.call_args_list]
        self.assertEqual(calls, [(1100, 20), (None, 20), (1090, 20), (1090, 30)])

    def test_bad_counts_are_rejected_before_using_the_lookup_budget(self):
        for count in ("", "many", "2.5", "-1", "0", "31"):
            with self.subTest(count=count):
                response = self.request(count=count)
                self.assertEqual(response.status_code, 400)
                self.assertIn("count", response.json["error"])
        self.assertFalse(server._review_hits)
        self.fetch.assert_not_called()
        self.assertEqual(self.request(count=1).status_code, 200)


if __name__ == "__main__":
    unittest.main()
