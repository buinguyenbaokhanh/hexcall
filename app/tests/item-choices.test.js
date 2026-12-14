import test from "node:test";
import assert from "node:assert/strict";
import { recipeGroups } from "../src/itemChoices.js";
import { emptyGame, matchesForPlan, rankForGame } from "../src/boardAdvice.js";

const recipe = (id, a, b) => ({ id, recipe: [{ id: a }, { id: b }] });
const recipes = [recipe("first", "a", "b"), recipe("second", "b", "c"), recipe("third", "a", "c")];
const items = Object.fromEntries(recipes.map((r, i) => [r.id, { n: 150, avg_placement: 4 + i / 10 }]));
const meta = Object.fromEntries(recipes.map(r => [r.id, r]));
const use = (...holders) => ({ n: 100, holders: holders.map(([id, n]) => ({ id, n })) });
const comp = {
  sig: "test", profile: { carry: "carry" }, lineup_ids: ["carry", "tank", "other"],
  item_uses: { first: use(["bench", 99]), second: use(["other", 5]), third: use(["tank", 90]) },
};
function compare(team, target = true, have = { a: 1, b: 1, c: 1 }) {
  return recipeGroups({ recipes, have, built: {}, stats: { items }, comps: [team], target: target ? { comp: team } : undefined });
}

test("automatic choices favour usable recipes and stay consistent with the displayed holder", () => {
  const game = { ...emptyGame, items: ["a", "b", "c"] };
  const { ready } = compare(comp);
  assert.deepEqual(ready.map(r => r.id), ["third", "second", "first"]);
  for (const r of ready) {
    const ranked = rankForGame([comp], game, meta, r.id, comp.sig);
    const result = matchesForPlan(ranked, game, r.id)[0];
    assert.equal(result?.match.gear[0]?.holder.id, r.holder?.id);
  }
  assert.deepEqual(compare(comp, false).ready.map(r => r.id), ["second", "third", "first"]);
  assert.equal(compare(comp, true, { a: 1 }).close[0].id, "third");
});

test("the named carry wins a comparison when supported, and missing evidence stays missing", () => {
  const team = { ...comp, item_uses: { ...comp.item_uses, second: use(["tank", 60], ["carry", 40]) } };
  const [first] = compare(team).ready;
  assert.equal(first.id, "second");
  assert.deepEqual(first.holder, { id: "carry", n: 40 });
  assert.equal(first.onCarry, true);
  const none = compare({ ...team, item_uses: {} }).ready;
  assert.ok(none.every(r => !r.supported && !r.holder));
});
