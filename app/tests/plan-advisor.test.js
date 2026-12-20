import test from "node:test";
import assert from "node:assert/strict";
import { SMEECH } from "../src/unlocks.js";
import { emptyGame, finishContext, rankForGame, nextMove } from "../src/boardAdvice.js";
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

test("a small holder-score difference does not flip Ahri to a weak plan", () => {
  const ahri = (name, avg, n, copies, held, holderAvg) => ({
    ...team(name, avg, 8), n,
    item_uses: { cap: { n: copies, holders: [{ id: "carry", n: held, avg: holderAvg }] } },
  });
  const strong = ahri("Choreographer", 4.09, 405, 173, 111, 4.10);
  const weak = ahri("K/DA", 5.42, 418, 166, 125, 5.33);
  const order = planRankings({ comps: { strong, weak } });
  strong.plan = order.get("strong");
  weak.plan = order.get("weak");
  const input = { ...game, items: ["cap"], level: "8" };
  const [comp, runnerUp] = rankForGame([weak, strong], input);
  assert.equal(comp.sig, "Choreographer");
  assert.ok(comp.match.score < runnerUp.match.score);
  const explanation = coachFacts({ comp, runnerUp, game: input }).fit.find(r => r.id === "comparison");
  assert.match(explanation.text, /Plan Rank.*#1.*#2/);
  const full = { ...input, owned: ["carry", "K/DA"] };
  assert.equal(rankForGame([strong, weak], full)[0].sig, "K/DA");
  assert.equal(rankForGame([strong, weak], { ...input, contested: ["Choreographer"] })[0].sig, "K/DA");
});

test("close fits cannot chain, override coverage or change with input order", () => {
  const group = [0, .2, .4].map((fit, i) => ({
    ...team("comp" + i, 4, 8), fit, plan: { rank: i + 1 },
  }));
  const order = r => rankForGame(r, game).map(c => c.sig);
  assert.deepEqual(order(group), ["comp1", "comp2", "comp0"]);
  assert.deepEqual(order([...group].reverse()), order(group));
  const focused = { ...group[2], fit: 0, item_uses: { AB: { n: 500, holders: [{ id: "carry", n: 1 }] } } };
  const other = { ...group[0], fit: .2, item_uses: {} };
  const input = { ...game, items: ["AB"] };
  assert.equal(rankForGame([other, focused], input, {}, "AB")[0].sig, "comp2");
  assert.equal(rankForGame([other, focused], input)[0].sig, "comp2");
  const combo = optimiseCombinations({
    comps: group, have: { a: 1, b: 1, c: 1, d: 1 },
    ready: ["AB", "CD"].map(id => ({ id, recipe: [...id].map(part => ({ id: part.toLowerCase() })) })),
  });
  assert.equal(combo[0].comp.sig, "comp1");
});

test("finishing-level evidence uses only published results from that level", () => {
  const comp = { ...team("K/DA Ahri", 5.42, 8), n: 418,
    levels: [{ level: 8, n: 296, avg: 6.1 }, { level: 9, n: 101 }, { level: 10, n: 21, avg: 1.38 }] };
  const at = level => finishContext(comp, { level });
  assert.match(at("8"), /6.10.*296 K\/DA Ahri boards that finished at level 8/);
  for (const level of ["", "7", "9", "10"]) assert.equal(at(level), "");
  assert.equal(finishContext(comp, { level: "8" }, { min_emerging_boards: 300 }), "");
});

test("a close call cannot sell a champion or switch the player's carry", () => {
  const keep = { ...team("keep", 4.2, 8), plan: { rank: 2 } };
  const alternative = { ...team("other", 3.9, 8), plan: { rank: 1 } };
  // Fit is 5 for the owned carry, just ahead of 4.9 from other factors.
  const sell = { ...alternative, lineup_ids: ["other"], profile: { carry: "other" }, fit: 4.9 };
  const swap = { ...alternative, profile: { carry: "other" }, fit: 3.9 };
  for (const rival of [sell, swap]) {
    const ranked = rankForGame([rival, keep], game);
    assert.equal(ranked[0].sig, "keep");
    assert.equal(ranked[1].match.score, 4.9);
  }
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
