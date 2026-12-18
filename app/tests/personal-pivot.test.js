import test from "node:test";
import assert from "node:assert/strict";
import { emptyGame } from "../src/boardAdvice.js";
import { pivotOptions, transitionTip } from "../src/personalPivot.js";
import { SERAPHINE, SONA } from "../src/unlocks.js";

const owned = ["a", "b", "c", "d", "e", "f", "flex"];
const game = { ...emptyGame, stage: "4-1", hp: "52", gold: "38", level: "7", owned };
const data = { a: 4, b: 2, c: 1, d: 2, e: 3, f: 4, x: 4, y: 3, z: 5, [SONA]: 7, [SERAPHINE]: 2 };
const championMeta = Object.fromEntries(Object.entries(data).map(([id, cost]) => [id, { cost }]));
function board(name, ids, avg_placement = 3) {
  return { sig: name, name, lineup_ids: ids, lineup_level: ids.length, avg_placement, profile: { carry: ids[0] } };
}
const short = board("A", [...owned.slice(0, 6), "x", "y"], 5.4);
const stretch = board("B", [...short.lineup_ids, "z"]);
const options = (fields, comps = [stretch, short], currentSig) =>
  pivotOptions({ comps, game: { ...game, ...fields }, championMeta, currentSig });

test("prefer a reachable route with the same carry, keep the original stats and respect a named plan", () => {
  const { available: [first, second] } = options({});
  assert.equal(first.comp, short);
  assert.equal(first.comp.avg_placement, 5.4);
  assert.equal(first.fit, "High");
  assert.equal(first.action, "Continue");
  assert.equal(first.cost, 7);
  assert.equal(second.cost, 12);
  assert.equal(second.fit, "Medium");
  assert.equal(second.action, "Long-Term Pivot");
  assert.equal(options({}, undefined, "B").available[0].action, "Flexible Pivot");
  assert.deepEqual(first.sell, ["flex"]);
});

test("budget, pressure, stage and scouting change effort independently of placement", () => {
  const poor = options({ gold: "0" }).available[0];
  assert.equal(poor.shortfall, 7);
  assert.equal(poor.action, "Over Budget");
  assert.match(transitionTip(poor, { ...game, gold: "0" }, String), /Save 7/);
  const urgent = options({ hp: "25" }).available[0];
  assert.equal(urgent.action, "Stabilise First");
  assert.match(transitionTip(urgent, { ...game, hp: "25" }, String), /current level/);
  assert.ok(options({ stage: "3-1" }).available[0].score > options({}).available[0].score);
  const contested = options({ contested: ["a"] }).available[0];
  assert.equal(contested.action, "Contested Carry");
  assert.notEqual(contested.fit, "High");
});

test("missed support quests block costs and transfers. Partial progress keeps the outstanding requirement", () => {
  const blocked = board("support", [...short.lineup_ids, SERAPHINE]);
  const quest = board("quest", [SONA, ...short.lineup_ids]);
  const result = options({ inspirations: "15" }, [blocked, quest]);
  assert.equal(result.unavailable[0].missed[0].reason, "deadline");
  assert.ok(!("buy" in result.unavailable[0]));
  assert.ok(!("moves" in result.unavailable[0]));
  assert.equal(result.available[0].action, "Needs Unlock");
  assert.match(result.available[0].rules[0].requirement, /5 more Collab/);
  assert.equal(options({ unlocked: [SERAPHINE] }, [blocked]).available.length, 1);
});

test("a stage or loose components alone never imply personal fit. Missing rosters have no shopping list", () => {
  const { available, unavailable } = options({ owned: [], items: ["DA_Component_RecurveBow"] },
    [short, { ...stretch, lineup_ids: [] }]);
  assert.equal(available[0].fit, "Preview");
  assert.equal(unavailable.length, 1);
  assert.ok(!("buy" in unavailable[0]));
  assert.equal(options({ owned: ["other"] }).available[0].action, "Full Rebuild");
});
