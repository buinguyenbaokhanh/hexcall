"""Offline regressions for the transition to Riot's single-set Unreal exports."""

import unittest
from unittest.mock import patch

from static_data import (NameResolver, build_augment_meta, build_champion_meta,
                         build_trait_meta, team_planner_codes)


class CatalogueTests(unittest.TestCase):
    def setUp(self):
        self.resolver = NameResolver({
            "version": "16.24.1",
            "champions": {
                "DA_19_Ahri": {"name": "Ahri", "cost": 4,
                               "image": {"full": "splash.png", "icon": "square.png"}},
                "DA_Akali_TrueDamage19": {"name": "Akali", "cost": 5},
                "DA_Seraphine19_Indie": {"name": "Seraphine", "cost": 2},
                "DA_Vi19": {"name": "Vi", "cost": 5},
            },
            "traits": {"DA_KDA19": {"name": "K/DA", "image": {"full": "kda.png"}},
                       "DA_Old18": {"name": "Old"}},
            "augments": {
                "DA_19_Test": {"name": "Test II", "image": {"full": "test.png"},
                               "description": "Gain an Ahri.<br><Rules>K/DA champions win. Viego.</>"},
                "DA_18_Reused": {"name": "Test I", "description": "Gain gold."},
                "DA_Unnamed": {"description": "Do not publish."},
                "TFT17_Augment_Old": {"name": "Old", "description": "Legacy."},
            },
        })
        source = patch("static_data._fetch_cdragon_raw", return_value={
            "setData": [{"number": 18, "mutator": "TFTSet18"}],
            "items": [{"apiName": "DA_18_Reused", "isAugment": True, "desc": "Stale.",
                       "icon": "Old_III.tex"}],
        })
        self.mirror = source.start()
        self.addCleanup(source.stop)

    def test_single_set_champions_and_trait_aliases_after_mirror_failure(self):
        self.mirror.side_effect = OSError("offline")
        champions = build_champion_meta(self.resolver, "19")
        self.assertEqual(set(champions), set(self.resolver.static["champions"]))
        ahri = champions["DA_19_Ahri"]
        self.assertEqual(ahri["cost"], 4)
        self.assertTrue(ahri["icon"].endswith("/16.24.1/img/tft-champion/square.png"))
        self.assertEqual(ahri["traits"], [])
        traits = build_trait_meta(self.resolver, 19)
        self.assertEqual(set(traits), {"DA_KDA19", "K/DA"})
        self.assertEqual(traits["DA_KDA19"], traits["K/DA"])
        self.assertEqual(traits["K/DA"]["breakpoints"], [])
        self.assertTrue(traits["K/DA"]["icon"].endswith("/tft-trait/kda.png"))

    def test_augment_refs_variants_and_descriptions_use_current_release(self):
        augments = build_augment_meta(self.resolver, 19)
        self.assertEqual(set(augments), {"DA_19_Test", "DA_18_Reused"})
        entry = augments["DA_19_Test"]
        self.assertEqual(entry["refs"], {"champions": ["DA_19_Ahri"], "traits": ["DA_KDA19"]})
        self.assertEqual(entry["variants"], ["DA_18_Reused"])
        self.assertEqual(entry["description"], "Gain an Ahri.\nK/DA champions win. Viego.")
        self.assertEqual(augments["DA_18_Reused"]["description"], "Gain gold.")
        self.assertFalse(any(a.get("rarity") for a in augments.values()))

    def test_unconfirmed_set_and_mixed_roster_are_rejected(self):
        for builder in (build_champion_meta, build_trait_meta, build_augment_meta):
            self.assertEqual(builder(self.resolver, 20), {})
        del self.resolver.static["augments"]["DA_19_Test"]
        self.assertEqual(build_augment_meta(self.resolver, 19), {})
        self.resolver.static["champions"]["DA_Vi18"] = {"name": "Vi"}
        for builder in (build_champion_meta, build_trait_meta, build_augment_meta):
            self.assertEqual(builder(self.resolver, 19), {})

    def test_available_mirror_keeps_legacy_metadata(self):
        self.mirror.return_value = {
            "setData": [{
                "number": 17, "mutator": "TFTSet17",
                "champions": [{"apiName": "TFT17_Test", "name": "Test", "traits": ["Band"],
                               "cost": 2, "role": "APCaster", "stats": {"hp": 450}}],
                "traits": [{"apiName": "TFT17_Band", "name": "Band",
                            "effects": [{"minUnits": 2, "style": 1}]}],
                "augments": ["TFT17_Bonus"],
            }],
            "items": [{"apiName": "TFT17_Bonus", "isAugment": True, "name": "Bonus",
                       "desc": "Gain a Test.", "icon": "Bonus_II.tex"}],
        }
        unit = build_champion_meta(self.resolver, 17)["TFT17_Test"]
        self.assertEqual(unit["traits"], ["Band"])
        self.assertEqual(unit["role_group"], "Caster")
        self.assertEqual(unit["stats"], {"Health": 450})
        self.assertEqual(build_trait_meta(self.resolver, 17)["Band"]["breakpoints"],
                         [{"units": 2, "style": 1}])
        self.assertEqual(build_augment_meta(self.resolver, 17)["TFT17_Bonus"]["rarity"], "Gold")

    @patch("static_data._cached_json")
    def test_pinned_planner_never_returns_another_sets_codes(self, cached):
        cached.return_value = {
            "TFTSet18": [{"character_id": "DA_Vi18", "team_planner_code": 7}],
        }
        self.assertEqual(team_planner_codes(19), {})
        self.assertEqual(team_planner_codes(18), {"DA_Vi18": 7})
        self.assertEqual(team_planner_codes(), {"DA_Vi18": 7})
