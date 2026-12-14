import test from "node:test";
import assert from "node:assert/strict";
import { emptyGame, lineupHolder, rankForGame, matchesForPlan } from "../src/boardAdvice.js";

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

test("a carry preference applies only to a supported focus in the selected comp", () => {
  const item = { n: 300, holders: [{ id: "bench", n: 150 }, { id: "tank", n: 100 }, { id: "carry", n: 50 }] };
  const teams = ["one", "two"].map(sig => comp(sig, {
    blue: item, swordBow: item, swordGloves: use(100, 50, "tank"), bowGloves: use(100, 40, "bench"),
  }, { sig }));
  assert.equal(lineupHolder(teams[0], "blue").id, "tank");
  assert.equal(lineupHolder(teams[0], "blue", true).id, "carry");
  assert.equal(lineupHolder(teams[0], "swordGloves", true).id, "tank");
  assert.equal(lineupHolder(teams[0], "bowGloves", true), undefined);
  assert.equal(lineupHolder(teams[0], "missing"), undefined);
  const game = { ...emptyGame, items: ["tear", "tear", "swordBow"] };
  const ranked = rankForGame(teams, game, meta, "blue", "one");
  const holders = sig => ranked.find(c => c.sig === sig).match.gear.map(g => g.holder.id);
  assert.deepEqual(holders("one"), ["carry", "tank"]);
  assert.deepEqual(holders("two"), ["tank", "tank"]);
});

test("crafting the selected recipe preserves relative fit with other completed items", () => {
  const teams = [
    comp("one", { blue: use(550), swordBow: use(300) }),
    comp("two", { blue: use(100), swordBow: use(680) }),
  ];
  const before = suggestions(teams, ["swordBow", "tear", "tear"], "blue");
  const after = suggestions(teams, ["swordBow", "blue"], "blue");
  const score = rows => rows.map(c => [c.name, c.match.score, c.match.gear.map(g => g.id)]);
  assert.deepEqual(score(before), score(after));
  assert.equal(before[0].match.gear[0].held, false);
  assert.equal(after[0].match.gear[0].held, true);
});

test("a fourth item on the same holder is an alternative and cannot inflate coverage or score", () => {
  const teams = [comp("A", {
    blue: use(40), swordBow: use(500), swordGloves: use(200), bowGloves: use(50), armor: use(100, 80, "tank"),
  })];
  const kept = ["swordBow", "swordGloves", "tear", "tear", "armor"];
  const { match } = suggestions(teams, [...kept, "bowGloves"], "blue")[0];
  assert.deepEqual(match.gear.map(g => g.id), ["blue", "swordBow", "swordGloves", "armor"]);
  assert.deepEqual(match.alternatives.map(g => g.id), ["bowGloves"]);
  assert.deepEqual(match.unmatched, []);
  assert.equal(match.score, suggestions(teams, kept, "blue")[0].match.score);
  assert.equal(match.heldCount, 3);
});

test("partial matches identify unreported built items once and exclude loose components", () => {
  const teams = [comp("A", { blue: use(400), swordBow: use(90, 70, "bench") })];
  const { match } = suggestions(teams, ["blue", "swordBow", "swordBow", "bowGloves", "tear"])[0];
  assert.deepEqual(match.gear.map(g => g.id), ["blue"]);
  assert.deepEqual(match.unmatched, ["bowGloves", "swordBow"]);
});

test("Thief’s Gloves reserve the entire holder whether they are focused or competing", () => {
  const teams = [comp("A", {
    DA_ThiefsGloves: use(20), blue: use(750), armor: use(90, 70, "tank"),
  })];
  const held = ["blue", "armor", "DA_ThiefsGloves"];
  const gloves = suggestions(teams, held, "DA_ThiefsGloves")[0].match;
  assert.deepEqual(gloves.gear.map(g => g.id), ["DA_ThiefsGloves", "armor"]);
  assert.deepEqual(gloves.alternatives.map(g => g.id), ["blue"]);
  const blue = suggestions(teams, held, "blue")[0].match;
  assert.deepEqual(blue.gear.map(g => g.id), ["blue", "armor"]);
  assert.deepEqual(blue.alternatives.map(g => g.id), ["DA_ThiefsGloves"]);
});

test("ties between holders, items and comps have a reproducible order", () => {
  const tied = { n: 40, holders: [{ id: "tank", n: 20 }, { id: "carry", n: 20 }] };
  const teams = ["two", "one"].map(sig => comp(sig, { swordBow: tied, blue: tied }, { sig }));
  const rows = suggestions(teams, ["swordBow", "blue"]);
  assert.deepEqual(rows.map(c => c.sig), ["one", "two"]);
  assert.deepEqual(rows[0].match.gear.map(g => [g.id, g.holder.id]), [["blue", "carry"], ["swordBow", "carry"]]);
  assert.equal(tied.holders[0].id, "tank");
});
