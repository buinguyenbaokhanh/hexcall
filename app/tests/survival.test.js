import assert from "node:assert/strict";
import test from "node:test";
import { emptyGame } from "../src/boardAdvice.js";
import { pivotOptions } from "../src/personalPivot.js";
import { roundPlan } from "../src/roundPlan.js";
import { SMEECH } from "../src/unlocks.js";

const owned = ["carry", "tank", "a", "b", "c", "d", "e", "f"];
const championMeta = Object.fromEntries([...owned, "flex", SMEECH].map(id =>
  [id, { name: id === SMEECH ? "Smeech" : id, cost: id === SMEECH ? 7 : 2 }]));
const team = (sig, ids) => ({
  sig, name: sig, lineup_ids: ids, lineup_level: ids.length,
  profile: { carry: "carry" }, plan: { late: ids.includes(SMEECH), rank: ids.length },
});
const current = team("Current", owned);
const cap = team("Cap", [...owned, SMEECH]);

function advise(fields, comps = [current, cap]) {
  const game = { ...emptyGame, stage: "5-2", owned, hp: "8", gold: "2", level: "9", ...fields };
  const { available } = pivotOptions({ game, comps, championMeta });
  return roundPlan({ game, available, championMeta, best: cap });
}

test("a spare unit and immediate upgrades take priority over saving under pressure", () => {
  for (const fields of [{}, { unlocked: [SMEECH] }, { gold: "30" }, { gold: "" },
    { hp: "60", form: "losing", unlocked: [SMEECH] }]) {
    const { next, play } = advise(fields);
    assert.match(next, /open slot.*spare.*this fight/);
    assert.doesNotMatch(next, /Save|Smeech/i);
    assert.deepEqual(play.units, owned);
  }
  assert.match(advise({}).upgrade.detail, /5g short.*Unlock Smeech/);
  assert.match(advise({ copies: { tank: 2 } }).next, /open slot.*tank if offered/);
});

test("eligible single purchases can fill the slot even when the current board has no template", () => {
  const flex = team("Flex", [...owned, "flex"]);
  for (const comps of [[current, cap], [cap]]) {
    assert.match(advise({ gold: "7", unlocked: [SMEECH] }, comps).next, /Add Smeech for 7g if offered/);
    assert.match(advise({}, [...comps, flex]).next, /Add flex for 2g if offered/);
    assert.match(advise({}, comps).next, /open slot.*this fight/);
  }
  assert.match(advise({ missed: [SMEECH] }, [cap]).next, /open slot.*this fight/);
});

test("saving for a known shortfall requires safety and a confirmed unlock", () => {
  const safe = { hp: "53", gold: "3" };
  assert.doesNotMatch(advise(safe).next, /Save/i);
  assert.match(advise({ ...safe, unlocked: [SMEECH] }).next, /4g more for Smeech/);
});
