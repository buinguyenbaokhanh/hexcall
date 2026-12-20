import assert from "node:assert/strict";
import test from "node:test";
import { emptyGame, rankForGame } from "../src/boardAdvice.js";
import { pivotOptions } from "../src/personalPivot.js";
import { roundPlan } from "../src/roundPlan.js";
import { SMEECH } from "../src/unlocks.js";

const owned = ["carry", "tank", "a", "b", "c", "d", "e", "f"];
const championMeta = Object.fromEntries([...owned, "flex", "x", "y", SMEECH].map(id =>
  [id, { name: id === SMEECH ? "Smeech" : id, cost: id === SMEECH ? 7 : 2 }]));
const board = (name, ids, late = false) => ({
  name, sig: name, lineup_ids: ids, lineup_level: ids.length, plan: { late, rank: late ? 2 : 1 },
  profile: { carry: "carry" }, board: ids.map(id => ({ id, play_rate: late ? 1 : undefined })),
});
const current = board("Current", owned);
const cap = board("Cap", [...owned, SMEECH], true);

function advise(fields, comps = [cap, current], itemMeta = {}, holders = {}) {
  const game = { ...emptyGame, owned, stage: "4-5", level: "8", hp: "22", gold: "8", ...fields };
  const { available } = pivotOptions({ game, comps, championMeta, itemMeta, holders });
  const transitions = new Map(available.map(r => [r.comp.sig, r]));
  const ranked = rankForGame(comps, game, itemMeta, undefined, undefined, transitions);
  const best = ranked[0];
  return { ...roundPlan({ best, game, available, championMeta, itemMeta }), best, ranked, available };
}

test("sparse summary rates cannot turn eight retained units into a late upgrade", () => {
  const result = advise({});
  assert.equal(result.best.name, "Current");
  assert.equal(result.ranked[0].match.factors.units, result.ranked[1].match.factors.units);
  assert.equal(result.play.title, "Current");
  assert.match(result.next, /before buying XP/);
  assert.match(result.upgrade.detail, /Level 9.*7g.*Unlock Smeech/);
  assert.doesNotMatch(JSON.stringify(advise({ missed: [SMEECH] }).upgrade), /Smeech|Cap/);
});

test("an unlocked upgrade needs both a spare slot and gold", () => {
  const atNine = { level: "9", hp: "53", unlocked: [SMEECH] };
  const poor = advise({ ...atNine, gold: "3" });
  assert.equal(poor.best.name, "Current");
  assert.match(poor.next, /open slot.*4g more/);
  const ready = advise({ ...atNine, gold: "7" });
  assert.equal(ready.best.name, "Cap");
  assert.equal(ready.play.title, "Current");
  assert.match(ready.next, /Add Smeech for 7g if offered/);
  assert.equal(advise({ ...atNine, owned: cap.lineup_ids }).play.title, "Cap");
  assert.doesNotMatch(advise({ ...atNine, gold: "" }).next, /Add Smeech/);
});

test("cost to level is a lower bound and never changes the unit price", () => {
  const state = { unlocked: [SMEECH], xpLeft: "20", hp: "55", form: "winning" };
  const result = advise(state, [cap]);
  assert.equal(result.available[0].cost, 7);
  assert.equal(result.available[0].minimum, 27);
  assert.match(result.upgrade.detail, /20g for next level.*19g short/);
  assert.match(advise({ ...state, gold: "32" }, [cap]).next, /20g on XP/);
  assert.match(advise({ ...state, gold: "32", form: "losing" }, [cap]).next, /before buying XP/);
  assert.match(advise({ ...state, gold: "32", form: "close" }, [cap]).next, /frontline upgrade/);
});

test("scouting and investment change the decision without inventing stars", () => {
  const state = { contested: ["carry"], hp: "54" };
  assert.match(advise(state).next, /Scout/);
  assert.match(advise({ ...state, copies: { carry: 8 } }).next, /One copy/);
  assert.match(advise({ ...state, stars: { carry: 3 } }).next, /complete/);
  const flex = board("Flex", [...owned.slice(0,-1), "flex"]);
  const tank = board("Tank", owned.map(id => id === "tank" ? "flex" : id));
  const better = advise({ stars: { tank: 2 }, copies: { tank: 3 } }, [tank, flex]);
  assert.equal(better.best.name, "Flex");
  assert.equal(better.available[0].comp.name, "Flex");
});

test("an economic unlock is a poor survival plan, confirmed or missed states remain distinct", () => {
  const pyke = "DA_Pyke19";
  const route = board("Quest", [...owned.slice(0,-1), pyke, "flex"]);
  const result = advise({ gold: "12" }, [route]);
  assert.match(result.next, /Keep f.*Skip the Pyke quest/);
  assert.match(result.upgrade.detail, /85g.*73g short/);
  assert.doesNotMatch(advise({ unlocked: [pyke] }, [route]).next, /quest/);
  assert.equal(advise({ missed: [pyke] }, [route]).available.length, 0);
  assert.equal(advise({ owned: [] }).play, undefined);
});
