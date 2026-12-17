import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { componentIndex, withEmblemRecipes } from "../src/inventory.js";
import { recipeGroups } from "../src/itemChoices.js";

const read = path => JSON.parse(readFileSync(new URL("../../data/" + path + ".json", import.meta.url)));
const manifest = read("manifest");
const meta = withEmblemRecipes(read("item-meta"), manifest.tft_set);
const skip = Number(manifest.tft_set) !== 19;

test("older snapshots get missing pairs without mutating the feed or replacing newer recipes", { skip }, () => {
  const id = "DA_KDA19_Emblem";
  const legacy = { ...meta, [id]: { ...meta[id], recipe: [] } };
  const complete = withEmblemRecipes(legacy, 19);
  assert.deepEqual(legacy[id].recipe, []);
  assert.deepEqual(complete[id].recipe.map(c => c.name), ["Spatula", meta.DA_Component_NeedlesslyLargeRod.name]);
  assert.equal(withEmblemRecipes(complete, 19), complete);
  assert.equal(withEmblemRecipes(legacy, 20), legacy);
  const updated = { ...meta, [id]: { recipe: [{ id: "new" }, { id: "recipe" }] } };
  assert.equal(withEmblemRecipes(updated, 19)[id], updated[id]);
});

test("every Set 19 component pair has one recipe in every sample, including small regions", { skip }, () => {
  const samples = manifest.slices.map(s => read(s.id).items);
  for (const items of [...samples, {}, { TFT_Emblem_CHANGEME: { n: 1 } }]) {
    const { components, recipes } = componentIndex(meta, 19, items);
    assert.equal(components.length, 10);
    assert.equal(recipes.length, 55);
    const pairs = new Map(recipes.map(r => [r.recipe.map(p => p.id).sort().join("+"), r.name]));
    const ids = components.map(c => c.id).sort();
    for (const [i, a] of ids.entries()) {
      for (const b of ids.slice(i)) assert.ok(pairs.has(a + "+" + b), a + "+" + b);
    }
    assert.equal(recipes.filter(r => r.name.endsWith(" Emblem")).length, 16);
    assert.equal(pairs.get("DA_Component_NeedlesslyLargeRod+DA_Component_Spatula"), "K/DA Emblem");
    assert.equal(pairs.get("DA_Component_FryingPan+DA_Component_RecurveBow"), "Swiftstriker Emblem");
    assert.equal(pairs.get("DA_Component_FryingPan+DA_Component_TearOfTheGoddess"), "Prodigy Emblem");
    assert.ok(!recipes.some(r => r.id === "DA_TrueDamage19_Emblem"));
  }
});

test("unmeasured emblems are craftable without ranked evidence or cross-set leakage", { skip }, () => {
  const stats = { items: { DA_BlueBuff: { n: 50 } } };
  const { recipes } = componentIndex(meta, 19, stats.items);
  const have = { DA_Component_FryingPan: 1, DA_Component_TearOfTheGoddess: 1 };
  const { ready } = recipeGroups({ recipes, have, built: {}, stats, comps: [] });
  assert.deepEqual(ready.map(r => r.name), ["Prodigy Emblem"]);
  assert.equal(ready[0].stat, undefined);
  assert.equal(ready[0].supported, false);
  const prior = componentIndex(meta, 18, {}).recipes;
  assert.ok(!prior.some(r => r.id.endsWith("19_Emblem") || r.id === "TFT_Emblem_CHANGEME"));
});
