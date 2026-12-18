import test from "node:test";
import assert from "node:assert/strict";
import { rankingCoverage, coveragePercent, placementInterval, sampleConfidence } from "../src/rankingStats.js";

test("coverage uses raw group counts and never invents a split for older samples", () => {
  const stats = { sample_size: 9744, comps: { a: { n: 1500 }, b: { n: 2057 } } };
  const data = rankingCoverage(stats);
  assert.equal(data.percent, "36.5%");
  assert.equal(data.ranked, 3557);
  assert.equal(data.excluded, 6187);
  assert.equal(data.emerging, null);
  assert.equal(data.below, null);
  assert.equal(data.floor, 200);
  assert.equal(data.discovery, 50);
});

test("only a complete, consistent breakdown gives an exact count of smaller groups", () => {
  const stats = {
    sample_size: 498, comps: { a: { n: 200 } },
    emerging_comps: { b: { n: 50 }, c: { n: 199 } },
    below_emerging: { boards: 49, comps: 1 },
  };
  const data = rankingCoverage(stats);
  assert.deepEqual(data.emerging, { boards: 249, comps: 2, partial: false });
  assert.deepEqual(data.below, { boards: 49, comps: 1 });
  assert.equal(rankingCoverage({ ...stats, sample_size: 499 }).below, null);
  stats.emerging_comps.c.partial = true;
  assert.equal(rankingCoverage(stats).emerging.partial, true);
  assert.equal(rankingCoverage(stats).below, null);
  stats.emerging_comps.a = { n: 50 };
  assert.equal(rankingCoverage(stats).emerging, null);
  assert.equal(rankingCoverage(stats).ranked, 200);
});

test("empty, missing or inconsistent totals never turn into a false percentage", () => {
  assert.equal(rankingCoverage({ sample_size: 0, comps: {} }), null);
  assert.equal(rankingCoverage({ sample_size: 100, comps: { a: { n: 200 } } }), null);
  assert.equal(rankingCoverage({ sample_size: 200, comps: { a: {} } }), null);
  assert.equal(rankingCoverage({ sample_size: 200, comps: {} }).percent, "0.0%");
  assert.equal(coveragePercent(1, 20000), "<0.1%");
  assert.equal(coveragePercent(19999, 20000), ">99.9%");
  assert.equal(coveragePercent(20000, 20000), "100.0%");
});

test("confidence bands describe size independently of placement or tier", () => {
  assert.deepEqual([null, 0, 200, 299, 300, 499, 500, 10000].map(sampleConfidence),
    [null, null, "Limited", "Limited", "Moderate", "Moderate", "High", "High"]);
});

test("mean-placement intervals require their own sample and stay inside the placement scale", () => {
  const comp = { n: 418, avg_placement: 5.421, stderr: .101 };
  assert.equal(placementInterval(comp), "5.22–5.62");
  assert.equal(placementInterval(comp, { boards: 418 }), "5.22–5.62");
  assert.equal(placementInterval(comp, { boards: 418, carry_changed: false }), null);
  assert.equal(placementInterval(comp, { boards: 58 }), null);
  assert.equal(placementInterval(comp, { boards: 58, avg_placement: 4, stderr: .2 }), "3.61–4.39");
  for (const stderr of [undefined, null, -1, NaN, Infinity]) assert.equal(placementInterval({ ...comp, stderr }), null);
  assert.equal(placementInterval({ ...comp, avg_placement: 1.05 }), "1.00–1.25");
  assert.equal(placementInterval({ ...comp, avg_placement: 7.95 }), "7.75–8.00");
});
