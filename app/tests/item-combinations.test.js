import test from "node:test";
import assert from "node:assert/strict";
import { optimiseCombinations } from "../src/itemCombinations.js";

const recipe = (id, a, b) => ({ id, recipe: [{ id: a }, { id: b }] });
const use = (counts = { carry: 100 }) => ({
  n: Object.values(counts).reduce((sum, n) => sum + n, 0),
  holders: Object.entries(counts).map(([id, n]) => ({ id, n, avg: 4.2 })),
});
const comp = (sig, item_uses, extra = {}) => ({
  sig, n: 1000, avg_placement: 4.3, lineup_ids: ["carry", "tank"],
  profile: { carry: "carry" }, item_uses, ...extra,
});
const pair = [recipe("AB", "a", "b"), recipe("CD", "c", "d")];
const parts = { a: 1, b: 1, c: 1, d: 1 };
const ids = rows => rows.map(row => row.id).sort();

test("skip the strongest single craft when it blocks two compatible items", () => {
  const input = {
    have: { ...parts, spare: 1 },
    ready: [recipe("AC", "a", "c"), ...pair],
    comps: [comp("one", { AC: use({ carry: 990 }), AB: use(), CD: use() })],
  };
  const before = structuredClone(input);
  const [plan] = optimiseCombinations(input);
  assert.deepEqual(ids(plan.crafts), ["AB", "CD"]);
  assert.deepEqual(plan.left, { spare: 1 });
  assert.deepEqual(input, before);
  assert.deepEqual(optimiseCombinations({ ...input, have: { a: 1, b: 1, c: 1 } }), []);
});

test("reserve existing slots and move a flexible third craft to another holder", () => {
  const [plan] = optimiseCombinations({
    have: { ...parts, e: 1, f: 1 }, built: { owned: 1, unsupported: 1 },
    ready: [...pair, recipe("EF", "e", "f")],
    comps: [comp("one", { owned: use(), AB: use(), CD: use(), EF: use({ carry: 500, tank: 10 }) })],
  });
  assert.deepEqual(ids(plan.equipped), ["owned"]);
  assert.deepEqual(plan.unused, { unsupported: 1 });
  assert.deepEqual(ids(plan.crafts.filter(r => r.holder.id === "carry")), ["AB", "CD"]);
  assert.deepEqual(ids(plan.crafts.filter(r => r.holder.id === "tank")), ["EF"]);
});

test("Thief's Gloves take all three slots whether crafted or already built", () => {
  const gloves = recipe("DA_ThiefsGloves", "g", "g");
  const items = { [gloves.id]: use(), AB: use(), CD: use({ carry: 500, tank: 10 }) };
  const input = { comps: [comp("one", items)], have: { ...parts, g: 2 } };
  assert.deepEqual(optimiseCombinations({ ...input, ready: [gloves, pair[0]] }), []);
  const [crafted] = optimiseCombinations({ ...input, ready: [gloves, pair[1]] });
  assert.equal(crafted.crafts.find(row => row.id === "CD").holder.id, "tank");
  const owned = { ready: pair, have: parts, built: { [gloves.id]: 1 } };
  assert.deepEqual(optimiseCombinations({ ...owned, comps: input.comps }), []);
  const [plan] = optimiseCombinations({
    ...owned, comps: [comp("one", { ...items, AB: use({ tank: 100 }) })],
  });
  assert.deepEqual(ids(plan.equipped), [gloves.id]);
  assert.ok(plan.crafts.every(row => row.holder.id === "tank"));
});

test("duplicate recipes require four parts and separate holders or evidence of stacking", () => {
  const ready = [recipe("blue", "tear", "tear")];
  const copies = (tear, holders, board) => optimiseCombinations({
    ready, have: { tear }, comps: [comp("one", { blue: use(holders) }, { board })],
  });
  const double = { id: "carry", items: ["blue", "blue"] };
  assert.deepEqual(copies(4), []);
  assert.deepEqual(copies(4, undefined, [{ ...double, popularItems: true }]), []);
  assert.deepEqual(copies(3, undefined, [double]), []);
  const [stacked] = copies(4, undefined, [double]);
  assert.deepEqual(ids(stacked.crafts), ["blue", "blue"]);
  assert.deepEqual(stacked.left, {});
  const [split] = copies(4, { carry: 100, tank: 50 });
  assert.deepEqual(ids(split.crafts.map(row => row.holder)), ["carry", "tank"]);
});

test("allocate finished copies separately and report any unassigned copies", () => {
  const [plan] = optimiseCombinations({
    ready: pair, have: parts, built: { owned: 3 },
    comps: [comp("one", { owned: use({ tank: 40, carry: 90 }), AB: use(), CD: use() })],
  });
  assert.deepEqual(ids(plan.equipped.map(row => row.holder)), ["carry", "tank"]);
  assert.deepEqual(plan.unused, { owned: 1 });
});

test("split finished and newly crafted copies of one item between recorded holders", () => {
  const input = { ready: pair, have: parts, built: { AB: 1, owned: 1 } };
  const make = counts => optimiseCombinations({
    ...input, comps: [comp("one", { AB: use(counts), CD: use(), owned: use() })],
  });
  assert.deepEqual(make({ carry: 800 }), []);
  const [plan] = make({ carry: 800, tank: 20 });
  const copies = [...plan.equipped, ...plan.crafts].filter(row => row.id === "AB");
  assert.deepEqual(ids(copies.map(row => row.holder)), ["carry", "tank"]);
  assert.deepEqual(plan.unused, {});
});

test("alternatives are distinct and deterministic across input, lineup and holder order", () => {
  const ready = [...pair, recipe("AC", "a", "c"), recipe("BD", "b", "d"),
    recipe("AD", "a", "d"), recipe("BC", "b", "c")];
  const run = (sigs, rows, holders) => optimiseCombinations({
    have: parts, ready: rows,
    comps: sigs.map(sig => comp(sig, Object.fromEntries(rows.map(row => [row.id, use(holders)])))),
  }).map(plan => [plan.comp.sig, plan.crafts.map(row => [row.id, row.holder.id])]);
  const plans = run(["one", "two"], ready, { carry: 100, tank: 100 });
  assert.deepEqual(plans, run(["two", "one"], ready.slice().reverse(), { tank: 100, carry: 100 }));
  assert.deepEqual(plans.map(([, rows]) => rows.map(([id]) => id).sort()).sort(),
    [["AB", "CD"], ["AC", "BD"], ["AD", "BC"]]);
});

test("never combine across lineups, assign benched units or silently change target", () => {
  const input = { ready: pair, have: parts };
  const partial = comp("partial", { AB: use(), CD: use({ bench: 900, tank: 0 }) });
  const other = comp("other", { CD: use() });
  assert.deepEqual(optimiseCombinations({ ...input, comps: [partial, other] }), []);
  const full = comp("full", { AB: use(), CD: use({ bench: 900, tank: 10 }) });
  const comps = [partial, full];
  assert.deepEqual(optimiseCombinations({ ...input, comps, targetSig: "partial" }), []);
  const [plan] = optimiseCombinations({ ...input, comps });
  assert.equal(plan.comp.sig, "full");
  assert.equal(plan.crafts.find(row => row.id === "CD").holder.id, "tank");
});

test("a recorded pair beats a popular-item fallback unless board fit outweighs it", () => {
  const gear = { AB: use(), CD: use() };
  const unit = { id: "carry", items: ["AB", "CD"] };
  const fallback = comp("a", gear, { board: [{ ...unit, popularItems: true }] });
  const recorded = comp("b", gear, { board: [unit] });
  const best = first => optimiseCombinations({ comps: [first, recorded], ready: pair, have: parts })[0];
  assert.equal(best(fallback).comp.sig, "b");
  assert.equal(best({ ...fallback, match: { score: 5 } }).comp.sig, "a");
});
