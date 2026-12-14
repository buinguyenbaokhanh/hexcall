import test from "node:test";
import assert from "node:assert/strict";
import {
  adjustCounts, componentIndex, countsOf, craftCombination, inventoryReducer, inventoryView, missingFrom, restoreInventory,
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
const clean = { selected: null, tab: null, query: "", compare: "" };
const choice = { selected: "DA_BlueBuff", tab: "all", query: "bb", compare: "My Comp" };
const reload = draft => restoreInventory(19, key => {
  assert.equal(key, "hexcall:inventory:19");
  return JSON.parse(JSON.stringify(draft));
});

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

test("a combination spends each copy once and preserves leftovers and existing items", () => {
  const [buff, shojin] = recipes;
  const have = Object.freeze({ [tear.id]: 5, [sword.id]: 2 });
  const built = Object.freeze({ DA_BlueBuff: 1, DA_Artifact: 1 });
  const expected = {
    have: { [sword.id]: 1 },
    built: { DA_BlueBuff: 3, DA_Artifact: 1, DA_Shojin: 1 },
  };
  assert.deepEqual(craftCombination(have, built, [buff, shojin, buff]), expected);
  assert.deepEqual(craftCombination(have, built, [buff, buff, shojin]), expected);
});

test("unavailable and malformed combinations fail without spending any components", () => {
  const [buff, shojin] = recipes;
  const have = Object.freeze({ [tear.id]: 2, [sword.id]: 1 });
  const built = Object.freeze({ DA_Artifact: 1 });
  for (const plan of [
    [], null, [buff, shojin], [shojin, buff], [buff, buff], [shojin, null],
    [{ id: "bad", recipe: [tear] }], [{ id: "bad", recipe: "xx" }],
    [{ recipe: [tear, tear] }], [{ id: tear.id, recipe: [tear, sword] }],
    [{ id: "bad", recipe: [tear, { id: "unknown" }] }],
  ]) assert.equal(craftCombination(have, built, plan), null);
  assert.equal(craftCombination({ [tear.id]: "2" }, built, [buff]), null);
  assert.equal(craftCombination(have, null, [buff]), null);
});

test("one undo after reload restores the entire pre-combination inventory and comparison", () => {
  const have = { [tear.id]: 3, [sword.id]: 1 };
  const built = { DA_Artifact: 1 };
  const original = { counts: { ...have, ...built }, view: choice, previous: null };
  const result = craftCombination(have, built, recipes);
  const crafted = inventoryReducer(original, { type: "commit", ...result, nextView: clean });
  const restored = reload(crafted);
  assert.deepEqual(restored.counts, { DA_Artifact: 1, DA_BlueBuff: 1, DA_Shojin: 1 });
  const undone = inventoryReducer(restored, { type: "undo" });
  assert.deepEqual(undone, original);
  assert.equal(inventoryReducer(undone, { type: "undo" }), undone);
});

test("legacy planner and advisor drafts merge once per set, even after clearing and reloading", () => {
  const store = {
    "hexcall:planner:19": { [tear.id]: 2 },
    "hexcall:planner:19:built": { DA_BlueBuff: 1 },
    "hexcall:planner:19:view": choice,
    "hexcall:advisor:19:game": { items: [tear.id, "DA_BlueBuff", "DA_BlueBuff", "DA_Artifact"] },
  };
  const read = key => store[key];
  const { counts, view } = restoreInventory(19, read);
  assert.deepEqual(view, choice);
  assert.deepEqual(counts, { [tear.id]: 2, DA_BlueBuff: 2, DA_Artifact: 1 });
  assert.deepEqual(restoreInventory(20, read), { counts: {}, view: clean, previous: null });
  store["hexcall:inventory:19"] = { counts: {}, previous: counts };
  const migrated = restoreInventory(19, read);
  assert.deepEqual(migrated, { counts: {}, view, previous: { counts, view } });
  assert.deepEqual(reload(migrated), migrated);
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

test("undo restores the original recipe and comparison after crafting, browsing and reloading", () => {
  const original = { counts: countsOf([tear.id, tear.id]), view: choice, previous: null };
  const built = inventoryReducer(original, {
    type: "commit", have: {}, built: { DA_BlueBuff: 1 },
    nextView: { selected: "DA_BlueBuff", tab: "all", query: "" },
  });
  assert.deepEqual(built.view, { ...choice, query: "" });
  const searched = inventoryReducer(built, { type: "view", next: { query: "shojin", selected: null } });
  const switched = inventoryReducer(searched, { type: "view", next: v => ({ compare: v.compare + " 2" }) });
  assert.deepEqual(switched.view, { ...choice, query: "shojin", selected: null, compare: "My Comp 2" });
  const undone = inventoryReducer(reload(switched), { type: "undo" });
  assert.deepEqual(undone, original);
  assert.equal(inventoryReducer(undone, { type: "undo" }), undone);
});

test("clear and clear board both preserve a single undo snapshot with all view fields", () => {
  const original = { counts: countsOf([sword.id, "DA_BlueBuff"]), view: choice, previous: null };
  for (const action of [
    { type: "commit", have: {}, built: {}, nextView: clean },
    { type: "replaceItems", items: [], reset: true },
  ]) {
    const cleared = reload(inventoryReducer(original, action));
    assert.deepEqual(cleared.counts, {});
    assert.deepEqual(cleared.view, clean);
    assert.deepEqual(inventoryReducer(cleared, { type: "undo" }), original);
  }
});

test("board edits reset filters but only an explicit reset drops the comparison", () => {
  const original = { counts: countsOf([tear.id, tear.id, sword.id]), view: choice, previous: null };
  const changed = inventoryReducer(original, { type: "replaceItems", items: [tear.id, tear.id] });
  assert.deepEqual(changed.view, { ...choice, tab: null, query: "" });
  assert.deepEqual(inventoryReducer(reload(changed), { type: "undo" }), original);
  const emptied = inventoryReducer(changed, { type: "replaceItems", items: [] });
  assert.deepEqual(emptied.view, { ...clean, compare: choice.compare });
  assert.deepEqual(inventoryReducer(reload(emptied), { type: "undo" }), { ...changed, previous: null });
});
