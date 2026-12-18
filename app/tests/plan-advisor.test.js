import test from "node:test";
import assert from "node:assert/strict";
import { emptyGame, rankForGame } from "../src/boardAdvice.js";
import { coachFacts } from "../src/coachFacts.js";
import { optimiseCombinations } from "../src/itemCombinations.js";
import { analysePivots } from "../src/itemFlex.js";
import { pivotOptions } from "../src/personalPivot.js";
import { planRankings } from "../src/planRanking.js";

const use = { n: 50, holders: [{ id: "carry", n: 50, avg: 4.1 }] };
const team = (name, avg_placement, level) => ({
  sig: name, name, n: 500, avg_placement, lineup_ids: ["carry", name],
  profile: { carry: "carry" }, levels: [{ level, pct: 1 }], item_uses: { AB: use, CD: use },
});
const comps = { late: team("late", 3, 9), regular: team("regular", 4, 8) };
const plans = planRankings({ comps });
const rows = Object.values(comps).map(c => ({ ...c, plan: plans.get(c.sig) }));
const game = { ...emptyGame, owned: ["carry"] };

test("equal fits use Plan Rank and explain why the raw placement leader lost the tie", () => {
  const [comp, runnerUp] = rankForGame(rows, game);
  assert.equal(comp.sig, "regular");
  assert.equal(comp.avg_placement, 4);
  const reason = coachFacts({ comp, runnerUp, game }).fit.find(row => row.id === "comparison");
  assert.match(reason.text, /Plan Rank/);
  assert.equal(pivotOptions({ comps: rows, game }).available[0].comp.sig, "regular");
  const betterFit = { ...game, owned: ["carry", "late"] };
  assert.equal(rankForGame(rows, betterFit)[0].sig, "late");
  assert.equal(pivotOptions({ comps: rows, game: betterFit }).available[0].comp.sig, "late");
});

test("equally useful crafts and item transfers follow Plan Rank unless a comp is selected", () => {
  const input = {
    comps: rows, have: { a: 1, b: 1, c: 1, d: 1 },
    ready: ["AB", "CD"].map(id => ({ id, recipe: [...id].map(part => ({ id: part.toLowerCase() })) })),
  };
  assert.equal(optimiseCombinations(input)[0].comp.sig, "regular");
  assert.equal(optimiseCombinations({ ...input, targetSig: "late" })[0].comp.sig, "late");
  const pivots = analysePivots({ source: team("source", 4, 8), comps: rows, items: [{ id: "AB" }] });
  assert.equal(pivots[0].comp.sig, "regular");
});
