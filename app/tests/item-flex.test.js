import test from "node:test";
import assert from "node:assert/strict";
import { analyseLoadout, craftToDelay, analysePivots, itemReach, pivotItems } from "../src/itemFlex.js";

const use = counts => ({
  n: Object.values(counts).reduce((a, b) => a + b, 0),
  holders: Object.entries(counts).map(([id, n]) => ({ id, n, avg: 4.2 })),
});
const team = (sig, item_uses, lineup_ids = ["front", "support", "new"]) => ({
  sig, name: sig, lineup_ids, profile: { carry: lineup_ids.at(-1) },
  n: 500, avg_placement: 4.1, item_uses,
});
const item = (id, holder) => ({ id, holder: holder ? { id: holder, n: 30 } : null });
const source = team("original", {
  armor: use({ front: 30 }), bow: use({ old: 30 }), mana: use({ support: 30 }),
  DA_ThiefsGloves: use({ front: 30 }),
}, ["front", "support", "old"]);
const pivots = (items, comps) => analysePivots({ source, items, comps, itemMeta: {} });
const find = (plan, id) => plan.moves.find(move => move.id === id);

test("item reach counts each lineup and each unique on-board holder with positive evidence", () => {
  const sample = [
    team("first", { bow: use({ new: 40, front: 2, bench: 900 }) }),
    team("second", { bow: use({ front: 50, other: 10 }) }, ["front", "other"]),
    team("absent", {}),
    team("bench", { bow: use({ bench: 90, new: 0 }) }),
    team("empty", { bow: { ...use({ new: 10 }), n: 0 } }),
  ];
  const { lineups, holders } = itemReach([...sample, { ...sample[0] }], "bow");
  assert.deepEqual([lineups, holders], [2, 3]);
  assert.equal(itemReach(sample, "unreported").lineups, 0);
  assert.equal(itemReach([], "bow").holders, 0);
});

test("crafting a combination preserves the pivot loadout without counting finished copies twice", () => {
  const plan = {
    crafts: [item("bow", "old"), item("mana", "support")],
    equipped: [item("armor", "front")], unused: { armor: 1 },
  };
  const before = pivotItems({ plan, built: { armor: 2 }, source });
  const after = pivotItems({ plan, built: { armor: 2, bow: 1, mana: 1 }, source });
  assert.deepEqual(before, [...plan.crafts, ...plan.equipped, item("armor")]);
  assert.deepEqual(after, before);
});

test("a single proposed recipe adds one copy and keeps any unassigned copies on the bench", () => {
  const board = { ...source, match: { gear: [item("bow", "old"), item("armor", "front")] } };
  const before = pivotItems({ source: board, built: { armor: 1, bow: 1 }, craftId: "bow" });
  const after = pivotItems({ source: board, built: { armor: 1, bow: 2 } });
  assert.deepEqual(before, [...board.match.gear, item("bow")]);
  assert.deepEqual(after, before);
});

test("a pivot gives a separate action for each copy and keeps items on retained champions", () => {
  const destination = team("target", {
    armor: use({ front: 10, new: 200 }), bow: use({ new: 20 }),
    mana: use({ new: 90 }), staff: use({ support: 50 }), rare: use({ bench: 90, support: 0 }),
  });
  const items = [item("armor", "front"), item("bow", "old"), item("mana", "support"),
    item("staff"), item("rare")];
  const [plan] = pivots(items, [destination]);
  assert.deepEqual(plan.keep.slice().sort(), ["front", "support"]);
  assert.deepEqual(plan.drop, ["old"]);
  assert.deepEqual(plan.add, ["new"]);
  assert.equal(plan.matched, 3);
  assert.equal(plan.moves.length, items.length);
  assert.equal(find(plan, "armor").kind, "stay");
  assert.equal(find(plan, "armor").to.id, "front");
  assert.equal(find(plan, "bow").kind, "move");
  assert.equal(find(plan, "bow").from.id, "old");
  assert.equal(find(plan, "bow").to.id, "new");
  assert.equal(find(plan, "staff").kind, "equip");
  assert.equal(find(plan, "staff").to.id, "support");
  assert.equal(find(plan, "mana").kind, "blocked");
  assert.equal(find(plan, "rare").kind, "missing");
});

test("skip the source, identical rosters in a different order and alternatives with no valid transfers", () => {
  const items = [item("bow", "old")];
  const same = team("same", source.item_uses, ["support", "old", "front"]);
  const offBoard = team("off-board", { bow: use({ old: 90 }) });
  const blocked = team("blocked", { bow: use({ new: 90 }) }, ["front", "old", "new"]);
  const target = team("target", { bow: use({ new: 30 }) });
  assert.deepEqual(pivots(items, [source, same, offBoard, blocked, target]).map(p => p.comp.sig), ["target"]);
  assert.deepEqual(pivots([], [target]), []);
});

test("a retained full-slot item occupies all slots even without a supported destination pairing", () => {
  const items = [item("bow", "old"), item("armor"), item("DA_ThiefsGloves", "front")];
  for (const gloves of [{}, { DA_ThiefsGloves: use({ new: 200 }) }]) {
    const [plan] = pivots(items, [team("target", {
      bow: use({ front: 500, new: 5 }), armor: use({ front: 300 }), ...gloves,
    })]);
    assert.equal(plan.matched, 1);
    assert.equal(find(plan, "bow").to.id, "new");
    assert.equal(find(plan, "armor").kind, "full");
    assert.equal(find(plan, "DA_ThiefsGloves").kind, gloves.DA_ThiefsGloves ? "blocked" : "missing");
  }
});

test("reuse the most copies, even when that requires a less common holder and more champion changes", () => {
  const items = [item("flex"), item("DA_ThiefsGloves")];
  const crowded = team("crowded", { flex: use({ new: 500 }), DA_ThiefsGloves: use({ new: 500 }) });
  const flexible = team("flexible", {
    flex: use({ new: 500, other: 5 }), DA_ThiefsGloves: use({ new: 40 }),
  }, ["front", "other", "new"]);
  const plans = pivots(items, [crowded, flexible]);
  assert.deepEqual(plans.map(p => [p.comp.sig, p.matched]), [["flexible", 2], ["crowded", 1]]);
  assert.equal(find(plans[0], "flex").to.id, "other");
  assert.equal(find(plans[0], "DA_ThiefsGloves").to.id, "new");
  assert.equal(plans[1].moves.filter(m => m.kind === "full").length, 1);
});

test("duplicate copies require separate holders unless a sampled build supports stacking", () => {
  const items = [item("bow", "old"), item("bow")];
  const one = team("one", { bow: use({ new: 100 }) });
  const [single] = pivots(items, [one]);
  assert.equal(single.matched, 1);
  assert.equal(single.moves.filter(m => m.kind === "full").length, 1);
  const [split] = pivots(items, [team("two", { bow: use({ new: 100, front: 10 }) })]);
  assert.equal(split.matched, 2);
  assert.deepEqual(split.moves.map(m => m.to.id).sort(), ["front", "new"]);
  const double = { id: "new", items: ["bow", "bow"] };
  const [observed] = pivots(items, [{ ...one, board: [double] }]);
  assert.equal(observed.matched, 2);
  const [fallback] = pivots(items, [{ ...one, board: [{ ...double, popularItems: true }] }]);
  assert.equal(fallback.matched, 1);
});

test("equal routes have a stable order and leave the caller's board and items intact", () => {
  const items = [item("bow", "old"), item("armor", "front")];
  const comps = ["left", "right"].map(id => team(id, {
    bow: use({ [id]: 50, support: 50 }), armor: use({ front: 50 }),
  }, ["front", "support", id]));
  const snapshot = structuredClone({ items, comps, source });
  const run = teams => pivots(items, teams).map(plan => [plan.comp.sig, find(plan, "bow").to.id]);
  const result = run(comps);
  assert.equal(result.length, 2);
  assert.deepEqual(run(comps.slice().reverse()), result);
  assert.deepEqual({ items, comps, source }, snapshot);
});

test("only proposed crafts can be delayed, and counts include all previously built copies", () => {
  const crafts = [item("bow", "old"), item("armor", "front")];
  const plan = { crafts, equipped: [item("mana", "support")], unused: {} };
  const comps = [
    team("full", { bow: use({ new: 35 }), armor: use({ front: 9 }), mana: use({ support: 8 }) }),
    team("partial", { armor: use({ front: 6 }), mana: use({ support: 15 }) }),
    team("no-mana", { armor: use({ front: 6 }), bow: use({ new: 25 }) }),
  ];
  const analysis = analyseLoadout({ source, comps, plan });
  assert.equal(analysis.full, 1);
  const hold = craftToDelay({ analysis, comps, crafts });
  assert.deepEqual(hold, { craft: crafts[0], count: 2, gain: 1 });
  assert.equal(craftToDelay({ analysis, comps, crafts: [] }), null);
});
