import test from "node:test";
import assert from "node:assert/strict";
import { levelPlans } from "../src/levelPlans.js";

const tank = "Magic Tank";
const caster = "Magic Caster";
const championMeta = Object.fromEntries([
  ["Guard", tank, 1], ["Scout", caster, 1], ["Singer", caster, 2],
  ["Shield", tank, 2], ["Juggler", "Attack Fighter", 1], ["Dancer", caster, 3],
  ["Drummer", tank, 3], ["Guitar", "Attack Caster", 3], ["Bass", tank, 4],
  ["Keys", caster, 4], ["Synth", tank, 5], ["Piano", caster, 7],
  ["Baron Nashor", "Attack Fighter", 7], ["Bench", tank, 2],
].map(([name, role, cost]) => [name, { name, role, cost, traits: ["Rock"], attack_range: role.includes("Caster") ? 4 : 1 }]));
const ids = ["Piano", "Keys", "Bass", "Synth", "Drummer", "Dancer", "Guitar", "Guard", "Singer", "Scout"];
const comp = { main_trait: { name: "Rock" }, profile: { carry: "Piano" } };
const view = {
  carries: [{ id: "Piano" }],
  units: [...ids, "Baron Nashor"].map(id => ({ id, play_rate: 0.6 })),
  lineup: { level: 10, units: ids },
  top_items: [{ holders: [{ id: "Piano" }, { id: "Keys" }] }],
};

test("suggested levels preserve the exact ranked lineup, viable openers and a temporary holder", () => {
  const plans = levelPlans({ view, comp, championMeta });
  assert.deepEqual(plans.map(p => p.level), [4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(plans.filter(p => p.observed).map(p => p.ids), [ids]);
  assert.equal(plans.at(-2).holder, "Keys");
  assert.equal(plans.at(-1).holder, "Piano");
  let prev = [];
  for (const [i, p] of plans.entries()) {
    assert.deepEqual(p.ids, p.variants[0].ids);
    assert.ok(p.variants.length > 1 && p.variants.length <= 3);
    const used = new Set();
    for (const [j, v] of p.variants.entries()) {
      assert.equal(v.observed, p.level === 10 && j === 0);
      assert.equal(v.ids.length, p.level);
      assert.equal(new Set(v.ids).size, p.level);
      const key = [...v.ids].sort().join("|");
      assert.ok(!used.has(key));
      used.add(key);
      assert.ok(!v.ids.includes("Baron Nashor"));
      assert.ok(v.ids.includes(v.holder));
      const meta = v.ids.map(id => championMeta[id]);
      assert.ok(meta.every(u => u.cost <= [2, 2, 3, 4, 5, 5, 7][i]));
      assert.ok(meta.filter(u => u.attack_range === 1).length >= 2);
      assert.ok(meta.some(u => u.attack_range > 1));
      assert.deepEqual(v.add, v.ids.filter(id => !prev.includes(id)));
      assert.deepEqual(v.drop, prev.filter(id => !v.ids.includes(id)));
    }
    prev = p.ids;
  }
});

test("a reroll plan highlights the appropriate cost and keeps the sample intact when levelling up", () => {
  const board = ["Singer", "Shield", "Dancer", "Drummer", "Guard", "Scout", "Bass"];
  const plans = levelPlans({ comp: { profile: { carry: "Singer", three_stars: ["Singer", "Shield"] },
    lineup_level: 7, lineup_ids: board }, championMeta });
  const six = plans.find(p => p.level === 6);
  assert.match(six.advice, /Roll .*Singer/);
  const eight = plans.find(p => p.level === 8);
  assert.equal(eight.observed, false);
  assert.deepEqual(eight.drop, []);
  assert.equal(eight.add.length, 1);
});

test("a missing catalogue keeps the exact sample and never fills a lineup with invented units", () => {
  const plans = levelPlans({ view, comp });
  assert.equal(plans.length, 1);
  assert.equal(plans[0].observed, true);
  assert.deepEqual(plans[0].ids, ids);
  assert.deepEqual(levelPlans({}), []);
});
