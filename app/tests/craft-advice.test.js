import test from "node:test";
import assert from "node:assert/strict";
import { craftAlternatives, craftTiming, sampleHolders, scoutingOptions } from "../src/craftAdvice.js";
import { emptyGame, matchesForPlan, rankForGame } from "../src/boardAdvice.js";
import { recipeGroups } from "../src/itemChoices.js";

const vest = { id: "v" }, cloak = { id: "c" }, belt = { id: "b" };
const recipes = [
  { id: "bramble", recipe: [vest, vest] },
  { id: "gargoyle", recipe: [vest, cloak] },
  { id: "sunfire", recipe: [vest, belt] },
  { id: "warmog", recipe: [belt, belt] },
];
const [bramble] = recipes;
const stats = { item_holders: { bramble: [
  { champion: "Nasus", n: 44 }, { champion: "Yorick", n: 122 }, { champion: "Other", n: 0 },
] } };
const comps = [{ sig: "Vayne", lineup_ids: ["Yorick", "Nasus"] }];

test("sample holders are actionable without fabricating lineup counts, even when a holder is present", () => {
  const game = { ...emptyGame, items: ["v", "v"] };
  const holders = sampleHolders(stats, "bramble", game);
  assert.deepEqual(holders.map(h => h.champion), ["Yorick", "Nasus"]);
  assert.equal(sampleHolders(stats, "bramble", { ...game, owned: ["Nasus"] })[0].champion, "Nasus");
  assert.equal(stats.item_holders.bramble[0].champion, "Nasus");
  assert.deepEqual(scoutingOptions(comps, holders, "bramble"), [{ comp: comps[0], champion: "Yorick" }]);
  const ranked = rankForGame(comps, game, { bramble }, "bramble");
  assert.deepEqual(matchesForPlan(ranked, game, "bramble"), []);
  assert.deepEqual(scoutingOptions([{ ...comps[0], item_uses: { bramble: { n: 29 } } }], holders, "bramble"), []);
});

test("timing changes for owned, contested, unconfirmed, gated and finished items", () => {
  const timing = (args = {}) => craftTiming({ holder: "Yorick", nameOf: id => id, ...args });
  const game = { ...emptyGame, owned: ["Yorick"] };
  assert.equal(timing().label, "Hold Components");
  assert.equal(timing({ game }).label, "Craft Now");
  assert.equal(timing({ game, target: { name: "Unverified" } }).wait, true);
  assert.equal(timing({ verified: true, game: { ...emptyGame, contested: ["Yorick"] } }).wait, true);
  assert.equal(timing({ verified: true, holder: "DA_Sona19" }).wait, true);
  assert.equal(timing({ held: true }).label, "Already Built");
  assert.equal(timing({ holder: null }).wait, true);
});

test("recipes compare exact ingredient deficits, account for spares and keep target evidence separate", () => {
  const costs = (have, id, target) => {
    const rows = recipeGroups({ recipes, have, built: {}, stats, comps, target });
    const active = rows.all.find(r => r.id === id);
    return Object.fromEntries(craftAlternatives(active, rows, have, target).map(({ row, after }) => [row.id, after]));
  };
  assert.deepEqual(costs({ v: 2 }, "bramble"), { gargoyle: [vest, cloak], sunfire: [vest, belt] });
  assert.deepEqual(costs({ v: 3 }, "bramble"), {});
  const have = { v: 2, c: 1 };
  assert.deepEqual(costs(have, "gargoyle"), { bramble: [vest] });
  assert.deepEqual(costs({ v: 1, c: 1 }, "gargoyle").bramble, [vest, vest]);
  assert.deepEqual(costs(have, "bramble").gargoyle, [vest]);
  assert.deepEqual(have, { v: 2, c: 1 });
  const comp = { ...comps[0], item_uses: { sunfire: { n: 25, holders: [{ id: "Yorick", n: 23 }] } } };
  assert.deepEqual(costs(have, "bramble", { comp }), { sunfire: [vest, belt] });
});
