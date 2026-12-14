"""Offline tests for tool retrieval and the per-answer context."""
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

# Chat tooling is optional. Supply only the decorator interface used by
# _run_tool, so tests exercise the actual lookups without a model or SDK.
stub = SimpleNamespace(beta_tool=lambda fn: SimpleNamespace(name=fn.__name__, func=fn))
with patch.dict(sys.modules, anthropic=stub):
    import chat


def lookup(tool, **args):
    return json.loads(chat._run_tool(tool, args))


class ChatEvidenceTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        current = patch.object(chat, "CURRENT", root)
        current.start()
        self.addCleanup(current.stop)
        for slice_id, n in (("global-all", 400), ("sg2-all", 200)):
            data = {
                "slice_id": slice_id, "slice_label": slice_id, "sample_size": 2000,
                "comp_names": {"c": "Jazz Mel", "d": "K/DA Mel"},
                "champion_names": {"m": "Mel", "v": "Vi", "x": "Xayah"},
                "item_names": {"a": "Blue Buff", "b": "Last Whisper", "r": "Radiant Giant Slayer"},
                "comps": {"c": {"n": n, "lineup_ids": ["m", "v"], "item_uses": {
                    "a": {"n": 120, "holders": [{"id": "v", "n": 10, "avg": 2.2},
                                               {"id": "m", "n": 50, "avg": 4.0},
                                               {"id": "x", "n": 60, "avg": 2.5}]},
                }}},
                "items": {"a": {"n": n}}, "champions": {"m": {"n": n}},
                "trait_names": {"j": "Jazz"},
                "traits": {"j": [{"units": 3, "n": n, "avg_placement": 4.0}]},
                "place_change": {"units": {"m": {"delta": -0.2, "curr": 4.0, "prev": 4.2,
                                                "n_curr": n, "n_prev": 200}}},
            }
            (root / (slice_id + ".json")).write_text(json.dumps(data))

    def test_all_lookups_default_to_selected_slice_and_reset_after_answer(self):
        def provider(system, messages):
            for tool, args in (("get_comp", {"name": "Jazz Mel"}), ("get_unit", {"name": "Mel"}),
                               ("get_item", {"name": "Blue Buff"}), ("get_trait", {"name": "Jazz"}),
                               ("tier_list", {}), ("biggest_movers", {})):
                self.assertEqual(lookup(tool, **args)["slice"], "sg2-all")
            self.assertEqual(lookup("biggest_movers")["worsened"], [])
            self.assertEqual(lookup("get_item", name="Blue Buff", slice_id="global-all")["boards"], 400)
            return {"answer": "Matched."}

        with patch.dict(chat.PROVIDERS, fake=provider):
            answer = chat.answer("Why?", provider="fake", slice_id="sg2-all")
        self.assertEqual(answer["references"][0], {
                "kind": "comp", "name": "Jazz Mel", "tab": "comps", "sig": "c", "sliceId": "sg2-all",
            })
        self.assertEqual(lookup("get_item", name="Blue Buff")["boards"], 400)

    def test_comp_keeps_board_and_copy_counts_separate_and_filters_holders(self):
        comp = lookup("get_comp", name="Jazz Mel", item="Blue Buff")
        self.assertEqual(comp["all_comp_boards"]["boards"], 400)
        row, = comp["items"]
        self.assertEqual(row["copies_in_comp"], 120)
        self.assertEqual([(h["champion"], h["copies"]) for h in row["lineup_holders"]],
                         [("Mel", 50), ("Vi", 10)])
        missing = lookup("get_comp", name="Jazz Mel", item="Last Whisper")["items"][0]
        self.assertIsNone(missing["copies_in_comp"])
        self.assertEqual(missing["lineup_holders"], [])
        self.assertIn("error", lookup("get_comp", name="Jazz Mel", item="Giant Slayer"))
        self.assertIn("error", lookup("get_comp", name="Mel"))
        self.assertIn("error", lookup("tier_list", kind="augments"))

    def test_failed_lookup_does_not_support_a_made_up_rate(self):
        def provider(system, messages):
            self.assertIn("error", lookup("get_comp", name="Jazz Mel"))
            return {"answer": "Mel wins 95% of games.", "tools_used": ["get_comp"]}

        with patch.dict(chat.PROVIDERS, fake=provider):
            answer = chat.answer("Win rate?", provider="fake", slice_id="unpublished")
        self.assertEqual(answer["references"], [])
        self.assertNotIn("95%", answer["answer"])
