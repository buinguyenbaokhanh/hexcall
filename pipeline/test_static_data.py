"""Offline regressions for the transition to Riot's single-set Unreal exports."""

import json
import unittest
from unittest.mock import patch

from static_data import (CHAMPION_REFERENCE, NameResolver, _complete_champions, build_augment_meta,
                         build_champion_meta, build_trait_meta, team_planner_code,
                         team_planner_codes)


class CatalogueTests(unittest.TestCase):
    def test_reviewed_patch_stats_preserve_riot_values_and_stop_at_next_patch(self):
        roster = json.loads(CHAMPION_REFERENCE.read_text())["champions"]
        def fill(patch):
            rows = {key: {"stats": {}} for key in roster}
            rows["DA_19_Ahri"].update(stats={"AD": 44}, attack_range=3)
            return _complete_champions(rows, 19, patch)

        before, current = fill("19.1"), fill("19.2")
        self.assertEqual((before["DA_Varus19"]["stats"]["Mana"], before["DA_Aphelios19"]["stats"]["AD"]),
                         (70, 60))
        self.assertEqual((current["DA_Varus19"]["starting_mana"], current["DA_Varus19"]["stats"]["Mana"]),
                         (30, 65))
        self.assertEqual(current["DA_Aphelios19"]["stats"]["AD"], 65)
        mundo = current["DA_DrMundo19"]["stats"]
        self.assertEqual((mundo["Armor"], mundo["MagicResist"]), (65, 65))
        self.assertEqual(current["DA_19_Ahri"]["stats"]["AD"], 44)
        self.assertEqual(current["DA_19_Ahri"]["attack_range"], 3)
        self.assertEqual(current["DA_Sona19"]["stats_patch"], "19.2")
        self.assertEqual(current["DA_Sona19"]["stats"]["Mana"], 240)
        self.assertEqual(fill("19.3")["DA_DrMundo19"]["stats"], {})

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

    def _reference(self):
        self.resolver.static["champions"]["DA_AkaliKDA19"] = {"name": "Akali", "cost": 4}
        return {"set": 19, "patch": "19.1", "champions": {
            "DA_19_Ahri": {
                "traits": ["K/DA", "Choreographer"], "classes": ["Choreographer"],
                "role": "Magic Caster", "role_group": "Caster", "stats": {"Health": 800, "AD": 40},
                "attack_range": 4, "starting_mana": 0,
                "name": "Ignored", "cost": 9, "icon": "ignored.png",
            },
            "DA_Akali_TrueDamage19": {"traits": ["True Damage", "Freestyle"]},
            "DA_AkaliKDA19": {"traits": ["K/DA"], "classes": []},
            "DA_Seraphine19_Indie": {},
            "DA_Vi19": {},
        }}

    @patch("static_data.CHAMPION_REFERENCE")
    def test_reference_matches_ids_and_keeps_riot_identity(self, reference):
        reference.read_text.return_value = json.dumps(self._reference())
        units = build_champion_meta(self.resolver, "19", patch="19.1")
        ahri = units["DA_19_Ahri"]
        self.assertEqual((ahri["name"], ahri["cost"]), ("Ahri", 4))
        self.assertTrue(ahri["icon"].endswith("/square.png"))
        self.assertEqual(ahri["classes"], ["Choreographer"])
        self.assertEqual(ahri["role"], "Magic Caster")
        self.assertEqual(ahri["stats"], {"Health": 800, "AD": 40})
        self.assertEqual(ahri["attack_range"], 4)
        self.assertEqual(ahri["starting_mana"], 0)
        self.assertEqual(ahri["stats_patch"], "19.1")
        self.assertEqual(units["DA_Akali_TrueDamage19"]["traits"], ["True Damage", "Freestyle"])
        self.assertEqual(units["DA_AkaliKDA19"]["traits"], ["K/DA"])
        self.assertEqual(units["DA_AkaliKDA19"]["classes"], [])
        self.assertNotIn("stats_patch", units["DA_AkaliKDA19"])

    @patch("static_data.CHAMPION_REFERENCE")
    def test_reference_hides_balance_values_without_exact_patch(self, reference):
        reference.read_text.return_value = json.dumps(self._reference())
        for version in (None, "19.10", "16.24.1"):
            with self.subTest(version=version):
                ahri = build_champion_meta(self.resolver, 19, patch=version)["DA_19_Ahri"]
                self.assertEqual(ahri["traits"], ["K/DA", "Choreographer"])
                self.assertEqual(ahri["classes"], ["Choreographer"])
                self.assertEqual(ahri["role_group"], "Caster")
                self.assertEqual(ahri["stats"], {})
                for key in ("stats_patch", "starting_mana", "attack_range"):
                    self.assertNotIn(key, ahri)

    @patch("static_data.CHAMPION_REFERENCE")
    def test_reference_requires_correct_set_and_entire_roster(self, reference):
        data = self._reference()
        rows = data["champions"]
        changed = {**rows, "DA_Extra19": rows["DA_Vi19"]}
        del changed["DA_Vi19"]
        for bad in ({**data, "set": 18}, {**data, "champions": changed}):
            reference.read_text.return_value = json.dumps(bad)
            ahri = build_champion_meta(self.resolver, 19, patch="19.1")["DA_19_Ahri"]
            self.assertEqual(ahri["traits"], [])
            self.assertEqual(ahri["stats"], {})

    @patch("static_data.CHAMPION_REFERENCE")
    def test_unreadable_reference_preserves_base_catalogue(self, reference):
        reference.read_text.return_value = "{"
        with self.assertLogs("static_data", level="WARNING"):
            units = build_champion_meta(self.resolver, 19, patch="19.1")
        self.assertEqual(units.keys(), self.resolver.static["champions"].keys())
        self.assertEqual(units["DA_19_Ahri"]["traits"], [])

    @patch("static_data.CHAMPION_REFERENCE")
    def test_reference_only_fills_gaps_in_live_champion_data(self, reference):
        reference.read_text.return_value = json.dumps(self._reference())
        self.mirror.return_value = {"setData": [{
            "number": 19, "mutator": "TFTSet19",
            "champions": [
                {"apiName": cid, "traits": ["Choreographer"], "role": "APTank",
                 "cost": c["cost"], "stats": {"hp": 900, "range": 2, "initialMana": 15}}
                for cid, c in self.resolver.static["champions"].items()
            ],
        }]}
        ahri = build_champion_meta(self.resolver, 19, patch="19.1")["DA_19_Ahri"]
        self.assertEqual(ahri["traits"], ["Choreographer"])
        self.assertEqual(ahri["classes"], ["Choreographer"])
        self.assertEqual((ahri["role"], ahri["role_group"]), ("APTank", "Tank"))
        self.assertEqual(ahri["stats"], {"Health": 900, "AD": 40})
        self.assertEqual((ahri["attack_range"], ahri["starting_mana"]), (2, 15))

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


class TeamPlannerTests(unittest.TestCase):
    @patch("static_data.PLANNER_REFERENCE")
    @patch("static_data._cached_json")
    def test_missing_reference_does_not_fall_back_to_another_set(self, cached, reference):
        reference.read_text.side_effect = FileNotFoundError
        cached.return_value = {
            "TFTSet18": [{"character_id": "DA_Vi18", "team_planner_code": 7}],
        }
        with self.assertLogs("static_data", level="WARNING"):
            self.assertEqual(team_planner_codes(19), {})
        cached.assert_not_called()
        self.assertEqual(team_planner_codes(18), {"DA_Vi18": 7})
        self.assertEqual(team_planner_codes(), {"DA_Vi18": 7})
        self.assertEqual(team_planner_code(["DA_Vi18"], team_planner_codes(18), 18),
                         "0107TFTSet18")

    @patch("static_data._cached_json")
    def test_set19_lookup_and_padded_example(self, cached):
        codes = team_planner_codes("19")
        cached.assert_not_called()
        roster = json.loads(CHAMPION_REFERENCE.read_text(encoding="utf-8"))["champions"]
        self.assertEqual(codes.keys(), roster.keys())
        # Independent example from https://tftez.gg/guides/team-codes/
        ids = ["DA_Annie19", "DA_Ashe19", "DA_Lulu19", "DA_Syndra19",
               "DA_Taric19", "DA_Yorick19", "DA_Zac19", "DA_Ziggs19"]
        self.assertEqual(team_planner_code(ids, codes, "19"),
                         "023f03f241642e43043f442444000000TFTSet19")

    def test_full_board_preserves_display_order(self):
        codes = team_planner_codes(19)
        ids = list(codes)[:10][::-1]
        code = team_planner_code(ids, codes, 19)
        self.assertRegex(code, r"^02[0-9a-f]{30}TFTSet19$")
        lookup = {n: cid for cid, n in codes.items()}
        self.assertEqual([lookup[int(code[i:i+3], 16)] for i in range(2, 32, 3)], ids)

    def test_invalid_board_never_encodes_partial_or_future_lineups(self):
        codes = team_planner_codes(19)
        ids = list(codes)
        for board in ([], ids[:11], ids[:2] + ["DA_Vi18"], [ids[0], ids[0]]):
            with self.subTest(board=board):
                self.assertIsNone(team_planner_code(board, codes, 19))
        self.assertIsNone(team_planner_code(ids[:3], codes, 19, max_units=2))
        self.assertEqual(team_planner_codes(20), {})
        self.assertIsNone(team_planner_code(ids[:2], codes, 20))

    @patch("static_data.PLANNER_REFERENCE")
    def test_invalid_reference_is_rejected(self, reference):
        for number, codes in [(18, {"A": 1}), (19, {"A": 1, "B": 1}),
                              (19, {"A": 0}), (19, {"A": 4096}), (19, {"A": True})]:
            with self.subTest(number=number, codes=codes):
                reference.read_text.return_value = json.dumps({"set": number, "codes": codes})
                self.assertEqual(team_planner_codes(19), {})
