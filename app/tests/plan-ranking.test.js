import assert from "node:assert/strict";
import test from "node:test";
import { comparePlans, planRankings } from "../src/planRanking.js";
import { sampleEvidence } from "../src/compEvidence.js";

const core = ["carry", "b", "c", "d", "e", "f", "g"];
const row = (avg_placement, ids = core, props = {}) => ({
  n: 200, avg_placement, top4_rate: .5, stderr: .12, lineup_ids: ids,
  board: ids.map(id => ({ id, carry: id === "carry", play_rate: .8 })), ...props,
});
const plans = comps => planRankings({ comps });
const near = (value, expected) => assert.ok(Math.abs(value - expected) < .00001);

test("finishes beyond ten count toward both late-game thresholds", () => {
  const result = plans({
    nine: row(3, core, { levels: [{ level: 9, pct: .88 }, { level: 11, pct: .02 }] }),
    ten: row(3, core, { levels: [{ level: 10, pct: .27 }, { level: 11, pct: .03 }] }),
  });
  assert.equal(result.get("nine").late, true);
  assert.equal(result.get("ten").late, true);
});

test("late finishes are separated before ordering by placement, even on a thin patch", () => {
  const comps = {
    regular: row(4.3, core, { levels: [{ level: 9, pct: .7999 }] }),
    upgrade: row(3, core, { levels: [{ level: 9, pct: .7 }, { level: 10, pct: .1 }] }),
    cap: row(2.5, core, { levels: [{ level: 10, pct: .3 }] }),
  };
  const old = structuredClone(comps);
  const result = plans(comps);
  assert.deepEqual([...result.keys()], ["regular", "cap", "upgrade"]);
  assert.equal(result.get("regular").late, false);
  assert.equal(result.get("cap").late, true);
  near(result.get("cap").score, 2.62);
  assert.deepEqual(comps, old);
  assert.equal(plans({}).size, 0);
});

test("83% level 9+ finishes belong with upgrades in both Plan Rank and the sample label", () => {
  const comps = {
    nidalee: row(3.508, core, { n: 244, levels: [
      { level: 8, n: 40, avg: 5.9 }, { level: 9, n: 151, avg: 3.48 }, { level: 10, n: 52, avg: 1.73 },
    ] }),
    gwen: row(3.652, core, { n: 230, levels: [
      { level: 8, n: 38, avg: 5.87 }, { level: 9, n: 139, avg: 3.78 }, { level: 10, n: 52, avg: 1.63 },
    ] }),
    regular: row(4, ["alternative"]),
  };
  const result = plans(comps);
  assert.deepEqual([...result.keys()], ["regular", "nidalee", "gwen"]);
  for (const sig of ["nidalee", "gwen"]) {
    assert.equal(result.get(sig).late, true);
    assert.equal(result.get(sig).adjustment, 0);
    near(result.get(sig).score, comps[sig].avg_placement + .12);
  }
  assert.equal(sampleEvidence(comps.nidalee).label, "83.2% Lv. 9+");
  assert.equal(sampleEvidence(comps.gwen).label, "83.0% Lv. 9+");
  assert.equal(sampleEvidence({ n: 30000, levels: [{ level: 9, n: 23999, pct: .8 }] }).skewed, false);
});

test("a majority of late finishes tempers the plan gradually, without inflating omitted levels", () => {
  const levels = [{ level: 8, n: 60, avg: 6 }, { level: 9, n: 100, avg: 3.4 }, { level: 10, n: 20, avg: 1 }];
  const comps = { strongFinish: row(3.9, core, { levels }), stable: row(4.1, ["other"]) };
  const original = structuredClone(comps);
  const result = plans(comps);
  // 120 of 200 boards finished at 9+, averaging 3. Shift 10% of the weight.
  near(result.get("strongFinish").adjustment, .3);
  near(result.get("strongFinish").score, 4.32);
  assert.equal(result.get("stable").rank, 1);
  assert.deepEqual(comps, original);
  assert.equal(planRankings({ comps, min_emerging_boards: 61 }).get("strongFinish").adjustment, 0);
  const partial = extra => plans({ a: row(3.9, core, { levels: [{ ...levels[0], ...extra }, ...levels.slice(1)] }) }).get("a");
  for (const extra of [{ avg: 2.9 }, { avg: null }, { n: 49 }, { n: 81 }, { n: null }]) {
    assert.equal(partial(extra).adjustment, 0);
  }
  const related = plans({ ...comps, base: row(5, core) });
  near(related.get("strongFinish").score, 4.45 + .12);
});

test("a stronger final variant must also stand up to the results of its shared core", () => {
  const result = plans({
    full: row(3.2, [...core, "extra"], { top4: 150 }),
    short: row(5.2, core, { n: 600, top4: 210 }),
    independent: row(4.2, ["else"]),
  });
  const { group, score } = result.get("full");
  assert.equal(group.n, 800);
  near(group.top4, .45);
  near(group.mean, 4.7);
  near(score, 4.82);
  near(result.get("short").score, 5.32);
  assert.deepEqual([...result.keys()], ["independent", "full", "short"]);
  assert.equal(plans({ full: row(3.2) }).get("full").group, null);
});

test("similar examples with different carries or too few recurring units stay separate", () => {
  const occasional = row(4);
  occasional.board.slice(-2).forEach(unit => { unit.play_rate = .49; });
  const result = plans({
    main: row(4), occasional,
    different: row(4.5, core, { profile: { carry: "g" } }),
    missing: row(4, core, { board: [] }),
    twoSlots: row(4.6, [...core, "x", "y"]),
  });
  assert.equal(result.get("main").group, null);
});

test("a chain of similar boards cannot pool two different endpoints", () => {
  const result = plans({
    a: row(4), b: row(4.1, [...core, "x"]), c: row(5.4, [...core, "x", "y"]),
  });
  assert.deepEqual(result.get("a").group.others, ["b"]);
  assert.equal(result.get("b").group.n, 600);
  assert.deepEqual(result.get("c").group.others, ["b"]);
});

test("noisy averages lose close comparisons, missing errors get a sample-size fallback", () => {
  const comps = {
    noisy: row(3.9, ["a"], { stderr: .2 }),
    steady: row(4, ["b"], { stderr: .05 }),
    legacy: row(3.98, ["c"], { stderr: null }),
  };
  const result = plans(comps);
  assert.equal(result.get("steady").rank, 1);
  assert.equal(result.get("legacy").measured, false);
  near(result.get("legacy").margin, Math.sqrt(5.25 / 200));
  assert.ok(comparePlans(comps.noisy, comps.steady) < 0);
  const ordered = Object.keys(comps).reverse().map(sig => ({ ...comps[sig], plan: result.get(sig) })).sort(comparePlans);
  assert.deepEqual(ordered.map(c => c.plan.rank), [1, 2, 3]);
});
