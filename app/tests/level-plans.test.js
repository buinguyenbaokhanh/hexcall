import test from "node:test";
import assert from "node:assert/strict";
import { carryPath, levelPlans } from "../src/levelPlans.js";
import { BARON } from "../src/unlocks.js";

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

test("a level 10 cap names a cheaper fallback and a route from the actual plans", () => {
  const plans = levelPlans({ view, comp, championMeta });
  assert.deepEqual(carryPath(plans, "Piano"), [
    { id: "Scout", label: "Early Holder" },
    { id: "Keys", label: "Mid Carry" },
    { id: "Piano", label: "Final Carry" },
  ]);
  assert.match(plans.at(-1).advice, /Keys.*HP.*Piano.*gold/);
  assert.deepEqual(carryPath(plans, "Unknown"), []);
  assert.deepEqual(carryPath(levelPlans({ view, comp }), "Piano"), []);
});

test("Baron occupies two slots with one ID on the ranked board and after levelling up", () => {
  const catalogue = { ...championMeta, [BARON]: championMeta["Baron Nashor"] };
  for (const level of [9, 10]) for (const carry of [BARON, "Scout"]) {
    const units = ["Scout", BARON, ...ids.slice(1, level - 2)];
    const sample = { lineup_ids: units, lineup_level: level, profile: { carry } };
    const plans = levelPlans({ comp: sample, championMeta: catalogue });
    assert.deepEqual(plans.map(p => p.level), [4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(plans.filter(p => p.observed).map(p => p.ids), [units]);
    assert.equal(plans.find(p => p.observed).holder, carry);
    assert.deepEqual(levelPlans({ comp: sample }).map(p => p.ids), [units]);
    for (const plan of plans) {
      assert.ok(plan.variants.length > 1);
      if (plan.level > level) {
        assert.deepEqual(plan.drop, []);
        assert.equal(plan.add.length, 1);
      }
      for (const option of plan.variants) {
        assert.equal(option.ids.includes(BARON), plan.level >= level);
        assert.equal(new Set(option.ids).size, option.ids.length);
        assert.equal(option.ids.length + Number(option.ids.includes(BARON)), plan.level);
      }
    }
  }
  const sample = { lineup: { level: 10, units: ids }, units: [{ id: BARON, play_rate: 1 }] };
  const plans = levelPlans({ view: sample, comp, championMeta: catalogue });
  assert.ok(plans.every(p => p.variants.every(v => !v.ids.includes(BARON))));
  const overfilled = { lineup_level: 9, lineup_ids: [BARON, ...ids.slice(1, 9)] };
  assert.ok(!levelPlans({ comp: overfilled, championMeta: catalogue }).some(p => p.observed));
});

test("an early observed quest champion stays in the sample but cannot leak into suggested swaps", () => {
  const core = ["Scout", "Guard", "Singer", "Shield", "Dancer", "Drummer"];
  for (const [id, meta, level] of [
    ["DA_Teemo19", { ...championMeta.Keys, name: "Teemo", cost: 5 }, 7],
    [BARON, championMeta["Baron Nashor"], 8],
  ]) {
    const units = [...core, id];
    const plans = levelPlans({
      comp: { lineup_ids: units, lineup_level: level, profile: { carry: "Scout" } },
      championMeta: { ...championMeta, [id]: meta },
    });
    const sample = plans.find(p => p.observed);
    assert.deepEqual(sample.ids, units);
    assert.deepEqual(sample.variants[0].ids, units);
    const swaps = sample.variants.slice(1);
    // A single swap can replace Teemo, but cannot fill both of Baron's slots.
    if (id === BARON) assert.equal(swaps.length, 0);
    else assert.ok(swaps.length > 0);
    assert.ok(swaps.every(swap => !swap.ids.includes(id)));
    assert.ok(plans.find(p => p.level === level + 1).ids.includes(id));
  }
});

test("a quest's own level still applies when extending an unusually early ranked board", () => {
  const id = "DA_Sona19";
  const units = ["Scout", "Guard", "Singer", "Shield", "Dancer", "Drummer", "Guitar", id];
  const plans = levelPlans({
    comp: { lineup_ids: units, lineup_level: 8, profile: { carry: "Scout" } },
    championMeta: { ...championMeta, [id]: { ...championMeta.Piano, name: "Sona" } },
  });
  assert.deepEqual(plans.find(p => p.observed).ids, units);
  const nine = plans.find(p => p.level === 9);
  assert.ok(nine.variants.every(v => !v.ids.includes(id) && v.ids.length === 9));
  assert.ok(plans.find(p => p.level === 10).ids.includes(id));
});

test("Advisor and Quick Start rank the same holders while an augment cut keeps its own rates", () => {
  const summary = {
    ...comp, n: 600, lineup_ids: ids, lineup_level: 10,
    profile: { ...comp.profile, champion_ids: ids, three_stars: [] },
    board: ids.filter(id => id !== "Scout").map(id => ({ id, play_rate: id === "Singer" ? .9 : .6 })),
    item_uses: { staff: view.top_items[0] },
  };
  const base = { ...view, boards: 600, units: [...summary.board, { id: "Scout", play_rate: .4 }] };
  const plans = detail => levelPlans({ comp: summary, championMeta, view: detail });
  assert.deepEqual(plans(base), plans());
  assert.equal(plans()[0].holder, "Singer");
  assert.equal(plans({ ...view, boards: 150, carry_changed: false })[0].holder, "Scout");
});

test("the path avoids repeat portraits and distinguishes damage dealers from compatible holders", () => {
  const finish = { level: 8, observed: true, holder: "Keys", ids: ["Keys"] };
  assert.deepEqual(carryPath([{ level: 4, holder: "Keys" }, finish], "Keys"), [
    { id: "Keys", label: "Carry Throughout" },
  ]);
  assert.deepEqual(carryPath([{ level: 4, holder: "Guitar" }, { level: 6, holder: "Guitar" }, finish], "Keys"), [
    { id: "Guitar", label: "Early Carry" }, { id: "Keys", label: "Final Carry" },
  ]);
});

test("a reroll plan highlights the appropriate cost and keeps the sample intact when levelling up", () => {
  const board = ["Singer", "Shield", "Dancer", "Drummer", "Guard", "Scout", "Bass"];
  const plans = levelPlans({ comp: { profile: { carry: "Singer", three_stars: ["Singer", "Shield"] },
    lineup_level: 7, lineup_ids: board }, championMeta });
  const six = plans.find(p => p.level === 6);
  assert.match(six.advice, /Roll .*Singer/);
  const seven = plans.find(p => p.level === 7);
  assert.match(seven.advice, /Singer.*two stars/);
  assert.doesNotMatch(seven.advice, /level 6/);
  const eight = plans.find(p => p.level === 8);
  assert.equal(eight.observed, false);
  assert.deepEqual(eight.drop, []);
  assert.equal(eight.add.length, 1);
});

test("the carry's cost determines the roll suggestion even when a cheaper target is more common", () => {
  const plans = levelPlans({ championMeta, comp: {
    profile: { carry: "Singer", reroll: true, three_stars: ["Scout", "Singer"] },
    lineup_level: 7, lineup_ids: ["Singer", "Shield", "Dancer", "Drummer", "Guard", "Scout", "Bass"],
  }, view: { units: [{ id: "Scout", play_rate: .99 }, { id: "Singer", play_rate: .87 }] } });
  assert.match(plans.find(p => p.level === 6).advice, /Roll .*Singer/);
  assert.doesNotMatch(plans.find(p => p.level === 5).advice, /Roll .*Scout/);
});

test("a flex change drops the removed reroll target and Seraphine's expired quest", () => {
  const sera = "DA_Seraphine19_Indie";
  const board = ["Singer", sera, "Shield", "Dancer", "Drummer", "Guard", "Scout", "Bass"];
  const plans = levelPlans({
    comp: { profile: { carry: "Singer", three_stars: ["Singer", "Seraphine"] },
      lineup_level: 8, lineup_ids: board },
    view: { units: board.filter(id => id !== sera).map(id => ({ id, play_rate: 1 })) },
    championMeta: { ...championMeta, [sera]: { ...championMeta.Singer, name: "Seraphine", traits: ["Indie"] } },
  });
  assert.match(plans[0].advice, /4 rerolls before the Stage 2 carousel/);
  const eight = plans.find(p => p.level === 8);
  assert.match(eight.advice, /still locked.*substitute/);
  const swap = eight.variants.find(v => !v.ids.includes(sera));
  assert.ok(swap);
  assert.doesNotMatch(swap.advice, /Seraphine/);
  for (const p of plans.slice(1)) for (const v of p.variants) {
    assert.doesNotMatch(v.advice, /unlock Seraphine/i);
    if (!v.ids.includes(sera)) assert.doesNotMatch(v.advice, /Seraphine/);
    if (p.level > 6) assert.doesNotMatch(v.advice, /level 6/);
  }
});

test("the latest interim holder is named only if the selected lineup keeps them", () => {
  const plans = levelPlans({ comp,
    view: { ...view, units: view.units.map(u => ({ ...u, play_rate: u.id === "Scout" ? 0 : 1 })),
      top_items: [{ holders: [{ id: "Piano" }, { id: "Scout" }] }] },
    championMeta: { ...championMeta, Bench: { ...championMeta.Bench, role: caster, attack_range: 4 } },
  });
  assert.equal(plans.at(-2).holder, "Scout");
  const finish = plans.at(-1);
  assert.match(finish.advice, /Scout/);
  const swap = finish.variants.find(v => !v.ids.includes("Scout"));
  assert.ok(swap);
  assert.doesNotMatch(swap.advice, /Scout/);
});

test("the Collab trio can leave as soon as Sona's counter fills, before the level 10 purchase", () => {
  const id = "DA_Sona19";
  const lineup = { level: 10, units: [id, ...ids.slice(1)] };
  const plans = levelPlans({ comp, view: { ...view, lineup, carries: [{ id }] },
    championMeta: { ...championMeta, [id]: { ...championMeta.Piano, name: "Sona" } } });
  assert.match(plans[0].advice, /3 different Collab.*20 Collab Inspirations.*replace.*before level 10/);
  for (const p of plans.filter(p => p.level >= 7)) for (const v of p.variants) {
    assert.match(v.advice, /20 Collab Inspirations.*drop the trio.*7 gold.*Sona at level 10/);
  }
});

test("a three-star flex pick outside the ranked lineup does not trigger a roll recommendation", () => {
  const plans = levelPlans({ championMeta, view,
    comp: { profile: { carry: "Piano", reroll: true, three_stars: ["Bench"] } } });
  assert.ok(plans.every(plan => !plan.advice.includes("for Bench") && plan.stage !== "After rolls"));
  assert.match(plans.at(-1).advice, /Stay with Keys/);
});

test("a missing catalogue keeps the exact sample and never fills a lineup with invented units", () => {
  const plans = levelPlans({ view, comp });
  assert.equal(plans.length, 1);
  assert.equal(plans[0].observed, true);
  assert.deepEqual(plans[0].ids, ids);
  assert.deepEqual(levelPlans({}), []);
});
