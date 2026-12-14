import test from "node:test";
import assert from "node:assert/strict";
import { emptyGame, rankForGame, matchesForPlan } from "../src/boardAdvice.js";

const recipe = (a, b) => ({ recipe: [{ id: a }, { id: b }] });
const meta = {
  blue: recipe("tear", "tear"),
  swordBow: recipe("sword", "bow"),
  swordGloves: recipe("sword", "gloves"),
  bowGloves: recipe("bow", "gloves"),
};
const use = (n, count = n, id = "carry") => ({
  n, holders: [{ id, n: count, share: count / n }],
});
const comp = (name, item_uses, props = {}) => ({
  name, lineup_ids: ["carry", "tank"], profile: { carry: "carry" },
  avg_placement: 4.4, n: 1000, top4_rate: .55, item_uses, ...props,
});
function suggestions(comps, items, focusId, props) {
  const game = { ...emptyGame, items, ...props };
  return matchesForPlan(rankForGame(comps, game, meta, focusId), game, focusId);
}

test("a focused recipe excludes alternate crafts and holders outside the lineup", () => {
  const teams = [
    comp("unrelated", { swordGloves: use(950) }),
    comp("substitute", { swordBow: use(500, 490, "bench") }),
    comp("matched", { swordBow: use(150), swordGloves: use(950), blue: use(500) }),
  ];
  const held = ["sword", "bow", "gloves", "blue"];
  const results = suggestions(teams, held, "swordBow");
  assert.deepEqual(results.map(c => c.name), ["matched"]);
  assert.deepEqual(results[0].match.gear.map(g => [g.id, g.held]), [["swordBow", false], ["blue", true]]);
  assert.deepEqual(suggestions(teams, ["sword", "gloves", "blue"], "swordBow"), []);
  assert.deepEqual(suggestions(teams, ["blue"], "blue").map(c => c.name), ["matched"]);
});

test("two Tears make one Blue Buff and overlapping alternatives never spend a component twice", () => {
  const teams = [comp("A", { tear: use(400), blue: use(500), swordBow: use(800), swordGloves: use(700) })];
  assert.deepEqual(suggestions(teams, ["tear"], "blue"), []);
  assert.deepEqual(suggestions(teams, ["tear", "tear"], "blue")[0].match.gear.map(g => g.id), ["blue"]);
  const options = suggestions(teams, ["sword", "bow", "gloves"])[0].match.gear;
  assert.equal(options.length, 1);
  assert.equal(options[0].id, "swordBow");
});

test("distinct item coverage takes priority, duplicate copies count once toward fit", () => {
  const teams = [
    comp("one", { swordBow: use(999) }, { avg_placement: 2.6 }),
    comp("both", { blue: use(80), swordBow: use(70) }),
  ];
  const once = suggestions(teams, ["blue", "sword", "bow"], "swordBow");
  const twice = suggestions(teams, ["blue", "blue", "sword", "bow"], "swordBow");
  assert.deepEqual(twice.map(c => c.name), ["both", "one"]);
  assert.equal(twice[0].match.score, once[0].match.score);
  assert.deepEqual(twice[0].match.gear.map(g => [g.id, g.copies]), [["swordBow", 1], ["blue", 2]]);
});

test("a chosen craft takes precedence, otherwise completed items break coverage ties", () => {
  const teams = [
    comp("craft", { swordBow: use(980), blue: use(800) }),
    comp("owned", { blue: use(130), bowGloves: use(70) }),
  ];
  const game = { ...emptyGame, items: ["blue", "bowGloves", "sword", "bow"] };
  assert.equal(rankForGame(teams, game, meta)[0].name, "owned");
  assert.equal(rankForGame(teams, game, meta, "swordBow")[0].name, "craft");
});

test("a few copies with perfect share lose to established holder evidence without changing reported results", () => {
  const teams = [
    comp("tiny", { blue: use(2) }, { n: 4, avg_placement: 2.5 }),
    comp("common", { blue: use(300, 260) }),
    comp("less frequent", { blue: use(300, 260) }, { n: 4000 }),
  ];
  const original = structuredClone(teams);
  const ranked = suggestions(teams, ["blue"]);
  assert.deepEqual(ranked.map(c => c.name), ["common", "less frequent", "tiny"]);
  assert.equal(ranked[0].avg_placement, 4.4);
  assert.equal(ranked[0].top4_rate, .55);
  assert.deepEqual(teams, original);
});

test("no personalised results for a lone component unless another input explains a match", () => {
  const teams = [
    comp("no evidence", { tear: use(50) }),
    comp("other", {}, { lineup_ids: ["other"] }),
  ];
  assert.deepEqual(suggestions(teams, ["tear"]), []);
  assert.deepEqual(suggestions(teams, ["tear"], undefined, { stage: "3-2", level: "6" }), []);
  assert.deepEqual(suggestions(teams, ["tear"], undefined, { owned: ["other"] }).map(c => c.name), ["other"]);
  assert.deepEqual(suggestions([{ ...teams[0], fit: 4 }, teams[1]], ["tear"]).map(c => c.name), ["no evidence"]);
  assert.equal(suggestions(teams, []), teams);
});

test("previewing an unavailable recipe does not suggest a conflicting craft", () => {
  const teams = [comp("A", { blue: use(750), swordBow: use(900) })];
  const result = suggestions(teams, ["blue", "sword", "bow"], null);
  assert.deepEqual(result[0].match.gear.map(g => g.id), ["blue"]);
});

test("among frequent holders, stronger item placements can outweigh small differences in usage", () => {
  const item = (n, avg) => ({ n, holders: [{ id: "carry", n, avg }] });
  const teams = [
    comp("common", { blue: item(500, 4.8) }),
    comp("successful", { blue: item(490, 3.5) }),
    comp("tiny", { blue: item(2, 1) }),
  ];
  assert.equal(suggestions(teams, ["blue"])[0].name, "successful");
});
