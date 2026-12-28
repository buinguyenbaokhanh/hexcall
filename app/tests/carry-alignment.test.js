import assert from "node:assert/strict";
import test from "node:test";
import { emptyGame, rankForGame } from "../src/boardAdvice.js";
import { pivotOptions, transitionTip } from "../src/personalPivot.js";
import { roundPlan } from "../src/roundPlan.js";

const base = ["mage", "other", "tank", "a", "b", "c", "d", "e"];
const championMeta = Object.fromEntries([...base, "temp", "flex"].map(id =>
  [id, { name: id, cost: id === "flex" ? 5 : 2 }]));
const itemMeta = { spell: { recipe: [{ id: "rod" }, { id: "glove" }] } };
function build(sig, carry, rank, n, ids = base) {
  return {
    sig, name: sig, n: 500, profile: { carry }, plan: { rank, late: ids.length === 9 },
    lineup_ids: ids, lineup_level: ids.length,
    item_uses: { spell: { n: 300, holders: [{ id: carry, n }] } },
  };
}
const popular = build("Popular", "other", 1, 50);
const mage = build("Mage", "mage", 3, 260, [...base].reverse());
const late = build("Extension", "mage", 2, 300, [...base, "flex"]);

function advise(fields, comps, holders = {}, currentSig) {
  const game = { ...emptyGame, owned: base, stage: "4-5", level: "8", hp: "22", gold: "8", ...fields };
  const { available } = pivotOptions({ game, comps, championMeta, itemMeta, holders, currentSig });
  const transitions = new Map(available.map(r => [r.comp.sig, r]));
  const [best] = rankForGame(comps, game, itemMeta, undefined, undefined, transitions);
  const [first] = available;
  return { first, best, tip: transitionTip(first, game, String),
    ...roundPlan({ game, best, available, championMeta, itemMeta }) };
}

test("a feasible craft resolves identical-board ties without counting components as finished gear", () => {
  for (const comps of [[popular, mage, late], [late, mage, popular]]) {
    const result = advise({ items: ["rod", "glove"] }, comps);
    assert.equal(result.best.sig, mage.sig);
    assert.equal(result.first.comp, mage);
    assert.deepEqual(result.first.moves, []);
    assert.equal(result.first.action, "Continue");
    assert.equal(result.play.title, mage.name);
    assert.match(result.next, /Craft spell for mage.*Upgrade mage/);
    assert.equal(result.upgrade.title, late.name);
  }
});

test("the cheaper transition buys the same recipient as the final build", () => {
  for (const hp of ["52", "19"]) {
    const result = advise({ owned: ["temp", ...base.slice(2)], level: "7", hp, gold: "38",
      items: ["spell"] }, [popular, late, mage], { "spell:0": "temp" });
    assert.equal(result.first.comp, mage);
    assert.equal(result.first.cost, 4);
    assert.equal(result.first.moves[0].to.id, "mage");
    assert.match(result.next, /temp equipped.*mage/);
    if (hp === "52") assert.match(result.tip, /Look for mage first/);
    else assert.match(result.tip, /Stabilise/);
  }
});

test("item fit cannot override a pin, a retained holder, scouting, or a different roster", () => {
  const fields = { items: ["spell"] }, comps = [popular, mage];
  for (const items of [[], ["rod"], ["unreported"]])
    assert.equal(advise({ items }, comps).first.comp, popular);
  assert.equal(advise(fields, comps, {}, popular.sig).first.current, true);
  assert.equal(advise(fields, comps, { "spell:0": "other" }).first.comp, popular);
  assert.equal(advise({ ...fields, contested: ["mage"] }, comps).first.comp, popular);
  const swap = build("Swap", "mage", 3, 300, [...base.slice(0, -1), "flex"]);
  assert.equal(advise(fields, [swap, popular]).first.comp, popular);
});

test("inspecting another carry on the same owned roster updates the round plan", () => {
  const game = { ...emptyGame, owned: base, items: ["rod", "glove"], level: "8", hp: "12" };
  const comps = [popular, mage];
  const { available } = pivotOptions({ game, comps, championMeta, itemMeta });
  assert.equal(available[0].comp, mage);
  const best = rankForGame(comps, game, itemMeta, undefined, popular.sig).find(c => c.sig === popular.sig);
  const result = roundPlan({ game, available, best, itemMeta, championMeta });
  assert.equal(result.play.title, popular.name);
  assert.match(result.next, /Craft spell for other.*Upgrade other/);
});

test("a selected extension keeps its carry on an itemless board with tied variants", () => {
  const game = { ...emptyGame, owned: base, level: "9", hp: "53", gold: "30" };
  const alternative = build("Other extension", "other", 4, 50, [...base, "temp"]);
  const comps = [popular, mage, late, alternative];
  const { available } = pivotOptions({ game, comps, championMeta, itemMeta, currentSig: late.sig });
  assert.equal(available[0].comp, popular);
  const plan = roundPlan({ game, available, best: late, championMeta });
  assert.equal(plan.play.title, mage.name);
  assert.match(plan.next, /Add flex for 5g/);
  assert.equal(plan.upgrade.title, late.name);

  const geared = { ...game, items: ["spell"] };
  const options = pivotOptions({ game: geared, comps, championMeta, itemMeta,
    holders: { "spell:0": "other" }, currentSig: late.sig });
  const fixed = roundPlan({ game: geared, available: options.available, best: late, championMeta });
  assert.equal(fixed.play.title, popular.name);
  assert.match(fixed.play.detail, /on other/);
});
