"""Set 19 Data Dragon fallback checks. No network or match data needed."""

import unittest
from unittest.mock import patch

from static_data import NameResolver, build_item_meta


class EmblemRecipeTests(unittest.TestCase):
    def setUp(self):
        items = {
            "DA_Component_Spatula": "Spatula", "DA_Component_FryingPan": "Frying Pan",
            "DA_Component_TearOfTheGoddess": "Tear", "DA_Component_NeedlesslyLargeRod": "Rod",
            "DA_KDA19_Emblem": "K/DA Emblem", "TFT_Emblem_CHANGEME": "Prodigy Emblem",
            "DA_TrueDamage19_Emblem": "True Damage Emblem", "DA_Pentakill19_Emblem": "Pentakill Emblem",
        }
        self.resolver = NameResolver({
            "version": "16.24.1", "champions": {"DA_Sona19": {"name": "Sona"}},
            "items": {key: {"name": name, "image": {"full": key + ".png"}}
                      for key, name in items.items()},
        })

    @patch("static_data._fetch_cdragon_items", side_effect=OSError("offline"))
    def test_fallback_requires_both_components_and_craftable_emblem(self, _):
        items = build_item_meta(self.resolver)
        recipe = items["DA_KDA19_Emblem"]["recipe"]
        self.assertEqual([c["name"] for c in recipe], ["Spatula", "Rod"])
        self.assertTrue(recipe[1]["icon"].endswith("/DA_Component_NeedlesslyLargeRod.png"))
        self.assertEqual([c["name"] for c in items["TFT_Emblem_CHANGEME"]["recipe"]],
                         ["Frying Pan", "Tear"])
        self.assertNotIn("recipe", items["DA_TrueDamage19_Emblem"])
        self.assertNotIn("recipe", items["DA_Pentakill19_Emblem"])  # no Sword in catalogue

    @patch("static_data._fetch_cdragon_items", return_value={})
    def test_reused_id_and_other_sets_are_untouched(self, _):
        self.resolver.static["items"]["TFT_Emblem_CHANGEME"]["name"] = "Other Emblem"
        self.assertNotIn("recipe", build_item_meta(self.resolver)["TFT_Emblem_CHANGEME"])
        self.resolver.static["champions"] = {"DA_Example20": {"name": "Example"}}
        self.assertNotIn("recipe", build_item_meta(self.resolver)["DA_KDA19_Emblem"])

    @patch("static_data._fetch_cdragon_items")
    def test_published_composition_wins(self, fetch):
        parts = ["DA_Component_FryingPan", "DA_Component_NeedlesslyLargeRod"]
        fetch.return_value = {"DA_KDA19_Emblem": {"desc": "", "effects": {}, "composition": parts}}
        recipe = build_item_meta(self.resolver)["DA_KDA19_Emblem"]["recipe"]
        self.assertEqual([c["id"] for c in recipe], parts)
