import assert from "node:assert/strict";
import test from "node:test";
import { compCount, compRate, modalTrait, reportedItems, reportedLevels, sampleEvidence, unreportedBoards } from "../src/compEvidence.js";

test("guide item coverage extends the base view only and preserves the copy denominator", () => {
  const holders = Array.from({ length: 7 }, (_, i) => ({ id: "unit" + i, n: 12, avg: 3 + i / 10 }));
  const comp = { n: 220, item_uses: {
    common: { n: 90, avg: 3.35, holders },
    rare: { n: 27, avg: 4.4, holders: [holders[6]] },
  } };
  const top = [{ id: "common", name: "Common", n: 90, avg: 3.35, holders: holders.slice(0, 6) }];
  const view = { boards: 220, top_items: top };
  const [common, rare] = reportedItems(comp, view);
  assert.deepEqual(common, { ...top[0], holders });
  assert.deepEqual(rare, { id: "rare", ...comp.item_uses.rare });
  assert.equal(top[0].holders.length, 6);
  assert.deepEqual(reportedItems(comp, { ...view, boards: 100 }), top);
  assert.deepEqual(reportedItems(comp, { ...view, carry_changed: false }), top);
  assert.deepEqual(reportedItems({ n: 220 }, view), top);
});

test("legacy rates recover only uniquely determined counts and round once", () => {
  const sona = { n: 302, win_rate: .596, top4_rate: .8377 };
  assert.equal(compCount(sona, "win_rate"), 180);
  assert.equal(compCount(sona, "top4_rate"), 253);
  for (const [n, key, rate, count, expected] of [
    [274, "top4_rate", .3285, 90, "32.8"],
    [8033, "win_rate", .0625, 502, "6.2"],
    [2074, "win_rate", .0935, 194, "9.4"],
  ]) {
    const comp = { n, [key]: rate };
    assert.equal(compCount(comp, key), count);
    assert.equal((100 * compRate(comp, key)).toFixed(1), expected);
    assert.equal(comp[key], rate);
  }
});

test("ambiguous or inconsistent rates stay approximate until counts are available", () => {
  const large = { n: 30000, win_rate: .5 };
  assert.equal(compCount(large, "win_rate"), null);
  assert.equal(compRate(large, "win_rate"), .5);
  assert.equal(compCount({ ...large, wins: 14999 }, "win_rate"), 14999);
  assert.equal(compCount({ n: 293, win_rate: .6 }, "win_rate"), null);
  assert.equal(compCount({ n: 0, win_rate: 0 }, "win_rate"), null);
  assert.equal(compCount({ n: 100, win_rate: 0 }, "win_rate"), 0);
});

test("reported level shares distinguish all, nearly all and filtered samples", () => {
  const comp = { n: 302, levels: [{ level: 10, pct: 1 }] };
  assert.equal(sampleEvidence(comp).hint, "All 302 finished at Lv. 10");
  assert.equal(sampleEvidence(comp).label, "Lv. 10 Only");
  assert.equal(sampleEvidence({ ...comp, n: 25000 }).tenOnly, false);
  assert.equal(sampleEvidence({ n: 25000, levels: [{level: 10, n: 24999, pct: 1}] }).label, ">99.9% Lv. 10");
  assert.equal(sampleEvidence({ n: 25000, levels: [{level: 10, n: 25000, pct: 1}] }).tenOnly, true);
  assert.deepEqual(reportedLevels(comp, { boards: 11 }), []);
  assert.deepEqual(reportedLevels(comp, { boards: 302, carry_changed: false }), []);
  assert.deepEqual(reportedLevels(comp, { boards: 302, level_curve: [] }), []);
  const levels = reportedLevels(comp, { boards: 50, level_curve: [{level: 9, pct: .9}] });
  assert.equal(unreportedBoards(levels, 50), 5);
  assert.equal(levels[0].pct, .9);
  assert.equal(sampleEvidence({ n: 50, levels }).hint, "90.0% finished at Lv. 9+");
  assert.equal(sampleEvidence({ n: 250, levels: [] }).label, "Small Sample");
  assert.equal(sampleEvidence({ n: 300, levels: [] }).label, "");
});

test("one trait count has its own share, independent of the overall active rate", () => {
  const trait = { units: 6, pct: .983, levels: [{units: 5, n: 65}, {units: 6, n: 105}] };
  assert.equal(modalTrait(trait, 302).pct, 105 / 302);
  assert.equal(modalTrait({ ...trait, units: 2 }, 302), null);
});
