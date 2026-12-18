import test from "node:test";
import assert from "node:assert/strict";
import { pivotCosts } from "../src/pivotCosts.js";
import { SERAPHINE, SONA } from "../src/unlocks.js";

const team = {
  lineup_ids: ["A", "B", "C"], lineup_level: 8, profile: { finish_level: 9 },
  board: [{ id: "A" }, { id: "flex" }],
};
const prices = { A: { cost: 1 }, B: { cost: 4 }, C: { cost: 5 }, flex: { cost: 5 } };

test("pivot buys exactly the missing one-star copies without credit for potential sales", () => {
  const game = { owned: ["A", "flex", "A", "flex"], level: "7", gold: "3" };
  const comp = { ...team, lineup_ids: [...team.lineup_ids, "B"] };
  assert.deepEqual(pivotCosts(comp, game, prices), {
    keep: ["A"], sell: ["flex"], buy: ["B", "C"], missingCosts: [],
    cost: 9, shortfall: 6, levelGap: 1,
  });
  assert.deepEqual(game.owned, ["A", "flex", "A", "flex"]);
  assert.deepEqual(comp.lineup_ids, ["A", "B", "C", "B"]);
});

test("unknown gold and level stay distinct from zero gold and a completed lineup", () => {
  const unknown = pivotCosts(team, { owned: ["A"], gold: "", level: "" }, prices);
  assert.equal(unknown.cost, 9);
  assert.equal(unknown.shortfall, null);
  assert.equal(unknown.levelGap, null);
  assert.equal(pivotCosts(team, { gold: "0" }, prices).shortfall, 10);
  assert.deepEqual(pivotCosts(team, { owned: team.lineup_ids, gold: 0, level: 9 }), {
    keep: team.lineup_ids, sell: [], buy: [], missingCosts: [], cost: 0, shortfall: 0, levelGap: 0,
  });
});

test("never report partial or non-shop prices as a full transition budget", () => {
  for (const cost of [undefined, null, 0, -1, 1.5, "2"]) {
    const plan = pivotCosts(team, { owned: ["C"], gold: "38" }, { A: prices.A, B: { cost } });
    assert.deepEqual(plan.missingCosts, ["B"]);
    assert.equal(plan.cost, null);
    assert.equal(plan.shortfall, null);
  }
});

test("no shopping list for a popular-unit mix or a missed unlock", () => {
  const game = { owned: ["A"], stage: "4-1", gold: "38", level: "7" };
  const blocked = { ...team, lineup_ids: ["A", SERAPHINE] };
  const meta = { [SERAPHINE]: { cost: 2 } };
  for (const comp of [{ board: team.board }, { lineup_ids: [] }, blocked]) {
    assert.deepEqual(pivotCosts(comp, game, meta), {
      keep: [], sell: [], buy: [], missingCosts: [], cost: null, shortfall: null, levelGap: null,
    });
  }
  assert.equal(pivotCosts(blocked, { ...game, unlocked: [SERAPHINE] }, meta).cost, 2);
});

test("a seven-gold quest unit is budgeted once, conditional on completing its unlock", () => {
  const game = { owned: ["A"], stage: "4-1", gold: "38", level: "7" };
  const plan = pivotCosts({ lineup_ids: ["A", SONA], lineup_level: 10 }, game, { [SONA]: { cost: 7 } });
  assert.deepEqual(plan.buy, [SONA]);
  assert.equal(plan.cost, 7);
  assert.equal(plan.shortfall, 0);
  assert.equal(plan.levelGap, 3);
});
