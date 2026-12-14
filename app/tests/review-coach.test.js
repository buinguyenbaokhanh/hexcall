import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDetails, readGames, practiceRun, coachingHistory, reviewMatch } from "../src/reviewCoach.js";

function team(carry, extra = []) {
  return {
    name: "Team " + carry, sig: carry, n: 80, avg_placement: 4,
    profile: { carry, finish_level: 9 }, levels: [{ level: 9, pct: .6 }],
    lineup_ids: [carry, ...extra],
    item_uses: { blade: { n: 50, holders: [{ id: carry, n: 30, avg: 4.2 }] } },
  };
}
const itemMeta = { blade: { name: "Blade", recipe: [{ id: "a" }, { id: "b" }] }, orb: { name: "Orb" } };
const stats = { champion_names: { A: "Alpha", B: "Beta" } };
const game = (at, place, details, sig = "A") => ({ at, place, details, sig, name: "Team " + sig });
function review(entry, before = [], options = [team("A"), team("B")]) {
  return reviewMatch({ game: entry, games: [entry, ...before], itemMeta, stats,
    comps: new Map(options.map(c => [c.sig, c])) });
}

test("legacy journal entries survive without inventing gold, flags, goals or star levels", () => {
  const rows = readGames([null, game(8, 0), game(Infinity, 1), game(1, 7),
    { ...game(2, 3, { gold: 0, stars: 10, level: 12, items: [null, "orb", "__proto__"] }),
      goal: { start: 7, kind: "constructor" }, check: { start: 8, done: "false" } }]);
  assert.deepEqual(rows.map(g => g.at), [2, 1]);
  assert.deepEqual(rows[0].details, { gold: 0, items: ["orb"] });
  assert.equal(rows[0].goal, undefined);
  assert.equal(rows[0].check, undefined);
  assert.deepEqual(rows[1].details, {});
  assert.deepEqual(cleanDetails({ flags: ["lowHP", "lowHP", "toString", "test"], gold: -1 }), { flags: ["lowHP"] });
  const old = review(rows[1], [], []);
  assert.match(old.evidence, /Placement alone/);
  assert.equal(old.route, undefined);
});

test("personal history uses only the selected game and earlier observations, scoped by comp and recency", () => {
  const games = Array.from({ length: 14 }, (_, i) => game(14 - i, i < 2 ? 1 : 6,
    i <= 3 || i >= 12 ? { flags: ["contested"] } : {}, i === 3 ? "B" : "A"));
  const history = coachingHistory(games, games[2]);
  assert.equal(history.average, 6);
  assert.equal(history.top, 0);
  assert.equal(history.same.length, 10);
  assert.deepEqual(history.repeated, [{ id: "contested", count: 2, total: 2, top: 0 }]);
  assert.equal(coachingHistory(games, games.at(-1)).repeated.length, 0);
});

test("gold checks skip top-four games and missing gold, but include explicit zero in the denominator", () => {
  const prior = [game(4, 6, { gold: 25 }), game(3, 3, { gold: 60 }), game(2, 5), game(1, 8, { gold: 0 })];
  const current = review(game(5, 7, { gold: 37 }), prior);
  assert.equal(current.kind, "gold");
  assert.match(current.evidence, /2 of 3/);
  assert.match(review(game(6, 5, { gold: 25 })).evidence, /5th with 25 gold/);
  assert.notEqual(review(game(6, 5, { gold: 24 })).kind, "gold");
  assert.notEqual(review(game(6, 5, { gold: 0 }), [game(5, 7, { gold: 50 }), ...prior]).kind, "gold");
  assert.equal(review(game(7, 1, { gold: 70 }), prior).kind, "position");
});

test("reported pressure wins over inferred checks and the backup drops the contested carry", () => {
  const entry = game(3, 6, { stars: 1, level: 7, gold: 35, flags: ["lateItems", "contested"],
    items: ["blade", "orb"] });
  const result = review(entry, [game(2, 7, { flags: ["contested"] })],
    [team("A"), team("C", ["A"]), team("B")]);
  assert.equal(result.kind, "contested");
  assert.match(result.evidence, /2 of 2/);
  assert.equal(result.route.comp.sig, "B");
  assert.equal(result.route.matched, 1);
  assert.equal(result.route.moves[1].kind, "missing");
  assert.equal(review(entry, [], [team("A")]).kind, "lateItems");
});

test("a quick entry may show a ranked example, but an unreported item never gets replaced with it", () => {
  const example = review(game(1, 6));
  assert.match(example.evidence, /30 of 50 copies of Blade/);
  assert.equal(example.route.matched, 1);
  const rare = review(game(2, 6, { items: ["orb"] }));
  assert.match(rare.action, /Orb/);
  assert.match(rare.evidence, /no reported pairing/);
  assert.ok(!rare.route && !rare.pairing);
  const flagged = review(game(3, 7, { flags: ["lateItems"], items: ["orb"] }));
  assert.match(flagged.action, /Blade/);
});

test("level and upgrade checks reference the actual unit, ranked finish distribution and reroll targets", () => {
  const level = review(game(1, 8, { level: 8 }));
  assert.equal(level.kind, "level");
  assert.match(level.evidence, /60.0%.*level 9/);
  assert.match(review(game(2, 7, { stars: 1 })).evidence, /Alpha finished at one star/);
  const c = team("A");
  c.profile = { ...c.profile, reroll: true, three_stars: ["Alpha", "Bravo"] };
  assert.match(review(game(3, 4), [], [c]).action, /Alpha and Bravo/);
});

test("practice tracks only the active goal's explicit responses and recomputes after edits and deletions", () => {
  const goal = { start: 5, kind: "contested" };
  const entries = [game(10, 6), { ...game(9, 1), check: { ...goal, done: true } },
    { ...game(8, 7), check: { ...goal, done: false } }, { ...game(4, 1), goal },
    { ...game(2, 1), check: { ...goal, start: 1, done: true } }];
  assert.deepEqual(practiceRun(entries).entries.map(g => g.at), [8, 9]);
  assert.equal(practiceRun(entries).done, 1);
  entries[2].check.done = true;
  assert.equal(practiceRun(entries).done, 2);
  assert.equal(practiceRun(entries.slice(2)).done, 1);
  assert.equal(practiceRun(entries.filter(g => !g.goal)), null);
});

test("third-item examples require both logged copies, a craftable recipe and enough boards", () => {
  const rows = [
    { n: 300, avg_placement: 4, items: ["blade", "blade", "special"] },
    { n: 220, avg_placement: 4.3, items: ["blade", "orb", "blade"] },
    { n: 24, avg_placement: 1.2, items: ["blade", "blade", "blade"] },
  ];
  const run = items => {
    const entry = game(7, 3, { items });
    return reviewMatch({ game: entry, games: [entry], stats: { ...stats, unit_items: { A: rows } },
      comps: new Map([["A", team("A")]]), itemMeta });
  };
  assert.equal(run(["blade", "blade"]).third, null);
  rows.push({ n: 26, avg_placement: 4.6, items: ["blade", "blade", "blade"] });
  assert.equal(run(["blade", "blade"]).third, "blade");
  assert.equal(run(["orb", "blade"]).third, "blade");
  assert.match(run(["blade", "orb", "blade"]).evidence, /220 boards/);
});
