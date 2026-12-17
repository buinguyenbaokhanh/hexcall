import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { levelPlans } from "../src/levelPlans.js";
import { sharedTraits } from "../src/lineupTraits.js";
import { BARON, boardUnlocks, collabSetup, jazzSetup, SONA, unlockFor } from "../src/unlocks.js";

const json = path => JSON.parse(readFileSync(new URL("../../" + path + ".json", import.meta.url), "utf8"));
const manifest = json("data/manifest");
const championMeta = json("data/champion-meta");
const set19 = { skip: Number(manifest.tft_set) !== 19 };

test("the Set 19 planner resolves the exact 32 quest IDs, including both Akali forms", () => {
  const ids = Object.keys(json("pipeline/reference/planner-set19").codes);
  const expected = [
    "DA_Kobuko19", "DA_Ashe19", "DA_Lulu19", "DA_Samira19", "DA_Seraphine19_Indie",
    "DA_Tristana19", "DA_Evelynn19", "DA_Tibbers19", "DA_Alistar19", "DA_Alune19",
    "DA_Jinx19", "DA_Kayle19", "DA_Thresh19", "DA_Vayne19", "DA_Wukong19", "DA_Yasuo19",
    "DA_Zac19", "DA_AkaliKDA19", "DA_Akali_TrueDamage19", "DA_Aphelios19", "DA_Gwen19",
    "DA_Janna19", "DA_LeeSin19", "DA_Mordekaiser19", "DA_Pyke19", "DA_Taliyah19",
    "DA_Teemo19", "DA_Vladimir19", "DA_BaronNashor19", "DA_Rakan19", "DA_Smeech19", "DA_Sona19",
  ];
  assert.deepEqual(ids.filter(unlockFor).sort(), expected.sort());
  for (const id of expected) {
    const rule = unlockFor(id);
    assert.equal(rule.id, id);
    assert.ok(rule.name && rule.requirement && rule.hint, id);
    if (!set19.skip) assert.ok(championMeta[id], id);
  }
  assert.equal(unlockFor("TFT16_Sona"), null);
  assert.deepEqual(boardUnlocks(["DA_Alune19", SONA, "DA_19_Ahri", SONA], SONA).map(r => r.id),
    [SONA, "DA_Alune19"]);
});

test("Rakan shows both streak targets without telling players to force a loss", () => {
  const quest = unlockFor("DA_Rakan19");
  assert.equal(quest.level, 8);
  assert.match(quest.requirement, /4 straight wins.*3 straight losses/);
  assert.match(quest.hint, /either streak.*in-game quest/);
  assert.doesNotMatch(quest.requirement, /complete both/i);
});

test("all published guides preserve the ranked board and keep unrelated or premature quests out of suggestions", set19, t => {
  // Earliest suggested board per quest champion cost, before individual level requirements.
  const firstLevel = { 1: 5, 2: 5, 3: 6, 4: 7, 5: 8, 7: 9 };
  let guides = 0, levels = 0, variants = 0, gated = 0;
  for (const slice of manifest.slices) {
    const stats = json("data/" + slice.id);
    for (const [sig, comp] of Object.entries(stats.comps)) {
      const label = slice.id + " / " + sig;
      const view = json("data/comps/" + slice.id + "/" + stats.comp_slugs[sig]).base;
      const target = [...view.lineup.units];
      const plans = levelPlans({ comp: { ...comp, sig }, view, championMeta });
      guides++;
      if (boardUnlocks(target).length) gated++;
      assert.deepEqual(view.lineup.units, target, label);
      assert.deepEqual(plans.filter(p => p.observed).map(p => p.ids), [target], label);
      for (const plan of plans) {
        levels++;
        assert.deepEqual(plan.variants[0].ids, plan.ids, label);
        for (const option of plan.variants) {
          variants++;
          if (option.observed) {
            assert.equal(plan.level, view.lineup.level, label);
            assert.deepEqual(option.ids, target, label);
            continue;
          }
          const context = label + " / level " + plan.level;
          assert.equal(option.ids.length + Number(option.ids.includes(BARON)), plan.level, context);
          assert.equal(new Set(option.ids.map(id => championMeta[id].name)).size, option.ids.length, context);
          for (const rule of boardUnlocks(option.ids)) {
            assert.ok(target.includes(rule.id), context + " added " + rule.name);
            const earliest = Math.max(rule.level, firstLevel[championMeta[rule.id].cost]);
            assert.ok(plan.level >= earliest, context + " introduced " + rule.name + " too early");
          }
        }
      }
    }
  }
  assert.ok(guides > 0 && levels > guides && variants > levels);
  t.diagnostic(`${guides} guides (${gated} with unlocks), ${levels} levels, ${variants} lineups including flex swaps`);
});

test("Smeech's temporary board activates nine traits with 12 gold and no quest champions", set19, () => {
  assert.equal(jazzSetup.length, 9);
  assert.equal(new Set(jazzSetup).size, 9);
  assert.deepEqual(boardUnlocks(jazzSetup), []);
  const units = jazzSetup.map(id => championMeta[id]);
  assert.equal(units.reduce((gold, u) => gold + u.cost, 0), 12);
  // Heartsteel activates at one. The other singletons have not reached their first breakpoint.
  const active = sharedTraits(jazzSetup, championMeta, undefined, true);
  assert.equal(active.length, 9);
  assert.deepEqual(Object.fromEntries(active.map(t => [t.name, t.names.length])), {
    Heartsteel: 1, Slayer: 2, Encore: 2, Prodigy: 2, Rock: 3, Juggernaut: 2,
    "Ionic Spark": 3, Swiftstriker: 2, Arcanist: 2,
  });
});

const trio = ["DA_Elise19", "DA_Karthus19", "DA_Qiyana19"];
const target = ["DA_19_Ahri", "DA_Alune19", "DA_DrMundo19", "DA_Garen19", "DA_KSante19",
  "DA_Leona19", "DA_Malzahar19", SONA, "DA_Viego19", "DA_Yone19"];

test("the Sona route keeps the player's three Collab champions through level 10 and sets up Alune", set19, () => {
  const comp = { lineup_ids: target, lineup_level: 10, profile: { carry: SONA } };
  const plans = levelPlans({ comp, championMeta });
  assert.deepEqual(plans.map(p => p.level), [4, 5, 6, 7, 8, 9, 10]);
  assert.match(unlockFor(SONA).requirement, /10.*20.*Collab/);
  for (const { level, ids, advice } of plans) {
    const before = [...ids];
    const setup = collabSetup(trio, level, ids, championMeta);
    assert.deepEqual(ids, before);
    assert.equal(setup.length, level);
    assert.equal(new Set(setup).size, level);
    assert.deepEqual(setup.slice(0, 3), trio);
    assert.ok(!setup.includes(SONA));
    assert.deepEqual(boardUnlocks(setup), []);
    if (level >= 7) {
      const eligible = setup.filter(id => championMeta[id].traits.some(t => t === "Heartsteel" || t === "Prodigy"));
      assert.ok(eligible.length >= 4);
      for (const id of ["DA_Sett19", "DA_KSante19", "DA_Malzahar19", "DA_Neeko19"]) assert.ok(setup.includes(id), id);
    }
    if (level < 10) assert.match(advice, /Collab/);
    assert.doesNotMatch(advice, /chase Sona|until you find Sona|gold left to roll/i);
  }
});

test("Collab previews reject unavailable champions, repeated picks and mutually exclusive Akalis", set19, () => {
  for (const id of [trio[0], "unknown", "DA_Rakan19", "DA_BaronNashor19", "DA_Smeech19", SONA]) {
    assert.equal(collabSetup([trio[0], trio[1], id], 10, target, championMeta), null, id);
  }
  assert.equal(collabSetup(["DA_AkaliKDA19", "DA_Akali_TrueDamage19", trio[0]], 10, target, championMeta), null);
  assert.equal(collabSetup([trio[0], trio[1], "DA_19_Ahri"], 4, target, championMeta), null);
  assert.equal(collabSetup(trio.slice(0, 2), 7, target, championMeta), null);
  for (const level of [3, 5.5, 11]) assert.equal(collabSetup(trio, level, target, championMeta), null);
});
