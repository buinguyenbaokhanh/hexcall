import test from "node:test";
import assert from "node:assert/strict";
import { itemStatus, rankedPlan } from "../src/rankedPlan.js";
import { quickStartItems } from "../src/quickStartItems.js";
import { unitGuide } from "../src/unitGuide.js";

const tear = { id: "tear", name: "Tear" };
const sword = { id: "sword", name: "Sword" };
const items = {
  blue: { name: "Blue Buff", recipe: [tear, tear] },
  shojin: { name: "Shojin", recipe: [sword, tear] },
  vest: { name: "Bramble Vest" },
};
const champions = {
  sona: { name: "Sona", role: "Magic Caster" },
  rell: { name: "Rell", role: "Magic Tank" },
  swain: { name: "Swain", role: "Magic Tank" },
};
const comp = {
  lineup_ids: ["sona", "swain", "rell"],
  board: [{ id: "sona", carry: true, items: ["vest", "vest", "vest"] }, { id: "swain" }, { id: "rell" }],
  item_uses: {
    vest: { n: 10, holders: [{ id: "swain", n: 5 }, { id: "rell", n: 5 }] },
    shojin: { n: 7, holders: [{ id: "sona", n: 2 }] },
    blue: { n: 6, holders: [{ id: "sona", n: 6 }] },
  },
};
const stats = { comps: { music: comp }, comp_names: { music: "K/DA Sona" } };

test("a pin resolves against the current sample and never falls back to another comp", () => {
  const plan = rankedPlan(stats, "music", champions, items);
  assert.equal(plan.name, "K/DA Sona");
  assert.equal(plan.sig, "music");
  assert.equal(rankedPlan(stats, "", champions, items), null);
  assert.equal(rankedPlan(stats, "toString", champions, items), null);
  assert.equal(rankedPlan({ comps: { other: comp } }, "music", champions, items), null);
  const updated = rankedPlan({ comps: { music: { ...comp, lineup_ids: ["sona", "swain"] } } },
    "music", champions, items);
  assert.deepEqual(updated.board.map(u => u.id), ["sona", "swain"]);
  assert.deepEqual(updated.holders.map(u => u.id), ["sona", "swain"]);
});

test("tied tanks and observed item priorities match Quick Start regardless of roster order", () => {
  const ranked = rankedPlan(stats, "music", champions, items);
  const priorities = plan => plan.holders.map(u => [u.id, u.items.map(i => i.id)]);
  assert.deepEqual(priorities(ranked), [["sona", ["blue", "shojin"]], ["rell", ["vest"]]]);
  assert.deepEqual(ranked.components.map(p => [p.id, p.uses]), [["tear", 14], ["sword", 2]]);
  for (const ids of [comp.lineup_ids, [...comp.lineup_ids].reverse()]) {
    const { itemRoster: roster } = unitGuide({
      units: ids.map(id => ({ id })), carries: [{ id: "sona" }],
      top_items: Object.entries(comp.item_uses).map(([id, row]) => ({ id, ...row })),
    }, champions, items);
    const quick = quickStartItems(roster, ids, roster.find(u => u.carry), items);
    assert.deepEqual(priorities(quick), priorities(ranked));
    assert.deepEqual(quick.components, ranked.components);
  }
});

test("an illustrated triple alone supplies neither holder priorities nor carousel components", () => {
  const plan = rankedPlan({ comps: { music: { ...comp, item_uses: undefined } } }, "music", champions, items);
  assert.equal(plan.board.length, 3);
  assert.deepEqual(plan.holders, []);
  assert.deepEqual(plan.components, []);
});

test("readiness needs both copies of a double recipe and never guesses missing recipes", () => {
  const blue = rankedPlan(stats, "music", champions, items).holders[0].items[0];
  const status = (have, built = {}) => itemStatus(blue, { have, built });
  assert.equal(status({}), "");
  assert.equal(status({ tear: 1 }), "Needs Tear");
  assert.equal(status({ tear: 2 }), "Ready");
  assert.equal(status({ tear: 2 }, { blue: 1 }), "Built");
  for (const meta of [undefined, {}, { recipe: [] }, { recipe: [tear] }]) {
    assert.equal(itemStatus({ id: "unknown", meta }, { have: { tear: 2 }, built: {} }), "");
  }
});

test("a tank with reported items but no unit sample is eligible only on its own lineup", () => {
  const { roster, itemRoster } = unitGuide({
    units: [{ id: "sona" }, { id: "swain" }],
    carries: [{ id: "sona" }],
    top_items: [{ id: "vest", n: 10, holders: [{ id: "swain", n: 3 }, { id: "rell", n: 7 }] }],
  }, champions, items);
  const carry = itemRoster.find(u => u.carry);
  const onBoard = ids => quickStartItems(itemRoster, ids, carry, items).holders[0].id;
  assert.equal(onBoard(["sona", "rell", "swain"]), "rell");
  assert.equal(onBoard(["sona", "swain"]), "swain");
  assert.equal(roster.some(u => u.id === "rell"), false);
  assert.equal(itemRoster.find(u => u.id === "rell").rate, undefined);
});
