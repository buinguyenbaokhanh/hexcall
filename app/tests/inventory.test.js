import test from "node:test";
import assert from "node:assert/strict";
import {
  adjustCounts, componentIndex, countsOf, inventoryView, missingFrom, restoreInventory,
} from "../src/inventory.js";

const tear = { id: "DA_Component_TearOfTheGoddess", name: "Tear Of The Goddess" };
const sword = { id: "DA_Component_BFSword", name: "B.F. Sword" };
const meta = {
  DA_BlueBuff: { name: "Blue Buff", recipe: [tear, tear] },
  DA_Shojin: { name: "Spear of Shojin", recipe: [sword, tear] },
  DA_18_Old: { recipe: [sword, sword] },
  TFT_Item_Old: { recipe: [sword, sword] },
};
const stats = { items: { DA_BlueBuff: {} }, item_names: { DA_Artifact: "Artifact" } };
const { components, recipes } = componentIndex(meta, 19, stats.items);

test("the current recipe set includes recipes missing from the chosen regional sample", () => {
  assert.deepEqual(components.map(c => c.short), ["Sword", "Tear"]);
  assert.deepEqual(recipes.map(r => r.id), ["DA_BlueBuff", "DA_Shojin"]);
});

test("one inventory preserves duplicates, non-recipe items and leftovers when crafting", () => {
  const ids = [tear.id, tear.id, sword.id, "DA_BlueBuff", "DA_BlueBuff", "DA_Artifact"];
  const counts = countsOf(ids);
  const { items, have, built } = inventoryView(counts, components, stats, meta);
  assert.deepEqual(items, ids);
  assert.deepEqual(have, { [tear.id]: 2, [sword.id]: 1 });
  assert.deepEqual(built, { DA_BlueBuff: 2, DA_Artifact: 1 });
  const buff = recipes[0];
  assert.deepEqual(missingFrom(have, buff.recipe), []);
  assert.deepEqual(missingFrom({ [tear.id]: 1 }, buff.recipe), [tear]);
  assert.deepEqual(adjustCounts(have, buff.recipe, -1), { [sword.id]: 1 });
  assert.deepEqual(adjustCounts(built, [buff], 1), { DA_BlueBuff: 3, DA_Artifact: 1 });
  assert.deepEqual(counts, { ...have, ...built });
});

test("legacy planner and advisor drafts merge once per set, even after clearing and reloading", () => {
  const store = {
    "hexcall:planner:19": { [tear.id]: 2 },
    "hexcall:planner:19:built": { DA_BlueBuff: 1 },
    "hexcall:advisor:19:game": { items: [tear.id, "DA_BlueBuff", "DA_BlueBuff", "DA_Artifact"] },
  };
  const read = key => store[key];
  const { counts } = restoreInventory(19, read);
  assert.deepEqual(counts, { [tear.id]: 2, DA_BlueBuff: 2, DA_Artifact: 1 });
  assert.deepEqual(restoreInventory(20, read), { counts: {}, previous: null });
  store["hexcall:inventory:19"] = { counts: {}, previous: counts };
  assert.deepEqual(restoreInventory(19, read), { counts: {}, previous: counts });
});

test("a missing catalogue cannot discard a draft, and invalid stored counts are ignored", () => {
  const { counts } = restoreInventory(19, () => ({
    counts: { [tear.id]: 1, DA_Shojin: 1, invalid: 0, old: -1, large: 1e12, wrong: "2", typo: 0.2 },
  }));
  assert.deepEqual(inventoryView(counts, [], {}, {}).items, [tear.id, "DA_Shojin"]);
  assert.deepEqual(inventoryView(counts, components, stats, meta), {
    have: { [tear.id]: 1 }, built: { DA_Shojin: 1 }, items: [tear.id, "DA_Shojin"],
  });
});
