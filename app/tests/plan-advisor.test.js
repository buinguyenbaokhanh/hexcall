import test from "node:test";
import assert from "node:assert/strict";
import { SMEECH } from "../src/unlocks.js";
import { emptyGame, rankForGame, nextMove } from "../src/boardAdvice.js";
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

test("the same eight units do not justify Jazz Ahri before the Smeech unlock", () => {
  const owned = ["Ahri", "Garen", "Leona", "Illaoi", "Galio", "Lucian", "Yuumi", "K'Sante"];
  const base = team("K/DA Ahri", 5.42, 8);
  const jazz = team("Jazz Ahri", 3.34, 9);
  for (const c of [base, jazz]) {
    c.lineup_ids = c === jazz ? [...owned, SMEECH] : owned;
    c.profile = { carry: "Ahri", finish_level: c === jazz ? 9 : 8 };
    c.board = c.lineup_ids.map(id => ({ id, carry: id === "Ahri", play_rate: c === jazz ? .98 : .89 }));
    c.item_uses = { AB: { n: 50, holders: [{ id: "Ahri", n: 50, avg: c.avg_placement }] } };
  }
  const ranks = planRankings({ comps: { base, jazz } });
  base.plan = ranks.get("base");
  jazz.plan = ranks.get("jazz");
  const game = { ...emptyGame, level: "8", owned, stage: "4-5", items: ["AB"] };
  const rank = changes => rankForGame([jazz, base], { ...game, ...changes });
  const [comp, runnerUp] = rank();
  assert.equal(comp.sig, base.sig);
  assert.equal(runnerUp.match.pending.id, SMEECH);
  assert.match(nextMove(runnerUp, game, {}), /Smeech.*Lv. 9.*9 non-unique traits/);
  const reason = coachFacts({ comp, runnerUp, game }).fit.find(row => row.id === "comparison");
  assert.match(reason.text, /Jazz Ahri.*Smeech/);
  assert.equal(rank({ level: "9" })[0].sig, base.sig);
  assert.equal(rank({ level: "9", unlocked: [SMEECH] })[0].sig, jazz.sig);
  assert.equal(rank({ level: "9", owned: [...owned, SMEECH] })[0].sig, jazz.sig);
  assert.deepEqual(rank({ missed: [SMEECH] }).map(c => c.sig), [base.sig]);
  assert.equal(rankForGame([jazz], game)[0].sig, jazz.sig);
});
