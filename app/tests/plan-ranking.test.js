import assert from "node:assert/strict";
import test from "node:test";
import { comparePlans, planRankings } from "../src/planRanking.js";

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
    regular: row(4.3, core, { levels: [{ level: 9, pct: .8999 }] }),
    upgrade: row(3, core, { levels: [{ level: 9, pct: .8 }, { level: 10, pct: .1 }] }),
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
