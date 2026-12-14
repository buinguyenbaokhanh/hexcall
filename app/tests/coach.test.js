import test from "node:test";
import assert from "node:assert/strict";
import { emptyGame, nextMove, rankForGame } from "../src/boardAdvice.js";
import { coachFacts } from "../src/coachFacts.js";
import { generateBrief } from "../src/coachModel.js";

const stats = {
  champion_names: { x: "Xayah", m: "Miss Fortune", v: "Vi" },
  item_names: { s: "Shojin", l: "Last Whisper", g: "Giant Slayer" },
};
function team(name, carry, uses) {
  return { name, sig: name, lineup_ids: [carry, "v"], profile: { carry, finish_level: 9 },
    board: [{ id: carry, items: ["s", "l", "g"] }], n: 500, avg_placement: 4.3,
    item_uses: { s: { n: 100, holders: [{ id: carry, n: uses }] } } };
}
const source = team("Gu Feng Xayah", "x", 80);
const other = team("Jazz Miss Fortune", "m", 50);
const text = facts => facts.map(f => f.text).join(" ");

test("why compares the actual holders across ranked neighbours and honours a pinned comp", () => {
  const game = { ...emptyGame, items: ["s"] };
  const [comp, runnerUp] = rankForGame([other, source], game, {});
  const { fit } = coachFacts({ comp, runnerUp, game, stats });
  assert.match(text(fit), /Xayah held 80.0%.*80\/100.*Miss Fortune held 50.0%.*50\/100/);
  assert.doesNotMatch(text(coachFacts({ comp, game, stats }).fit), /Miss Fortune/);
});

test("an unavailable preview stays out of the ranked facts and HP advice never assumes a craft", () => {
  const game = { ...emptyGame, hp: "23", gold: "16", level: "6", owned: ["x"] };
  const [comp] = rankForGame([source], game);
  const { fit, risk } = coachFacts({ comp, stats, game,
    excluded: { name: "Blue Buff", missing: [{ name: "Tear" }] } });
  assert.match(text(fit), /Blue Buff needs Tear.*didn’t count/);
  assert.match(text(fit), /Xayah/);
  assert.match(text(risk), /23 HP.*16 gold.*3 levels/);
  assert.doesNotMatch(nextMove(comp, game, {}), /finish an item|craft/i);
});

test("only jointly recorded items suggest a third item, with no claims about synthetic builds", () => {
  const plan = { crafts: ["s", "l"].map(id => ({ id, holder: { id: "x", n: 80 } })), equipped: [] };
  const recorded = coachFacts({ comp: source, stats, plan });
  assert.match(text(recorded.fit), /Shojin and Last Whisper together.*Giant Slayer/);
  const popular = { ...source, board: [{ ...source.board[0], popularItems: true }] };
  const fallback = coachFacts({ comp: popular, stats, plan });
  assert.doesNotMatch(text(fallback.fit), /together|Giant Slayer/);
  assert.match(text(fallback.risk), /separately/);
  const duplicate = { ...plan, crafts: [plan.crafts[0], plan.crafts[0]] };
  assert.doesNotMatch(text(coachFacts({ comp: source, stats, plan: duplicate }).fit), /together/);
});

test("a pivot away from a contested carry must actually drop them, even for partial transfers", () => {
  const comp = { ...source, match: { blocked: ["x"] } };
  const route = { comp: other, keep: ["v"], add: ["m"], matched: 1, moves: [
    { id: "s", kind: "move", from: { id: "x" }, to: { id: "m" } },
    { id: "l", kind: "blocked", from: { id: "v" } },
  ] };
  const kept = { ...route, matched: 2, comp: { ...other, name: "Keeps Xayah", lineup_ids: ["m", "x"] } };
  const analysis = { source: comp, items: [{ id: "s" }, { id: "l" }], routes: [kept, route] };
  const { pivot } = coachFacts({ comp, stats, analysis });
  assert.match(text(pivot), /Jazz Miss Fortune fits 1 of 2.*Shojin from Xayah to Miss Fortune.*Last Whisper is locked on Vi/);
  assert.doesNotMatch(text(pivot), /Keeps Xayah/);
  analysis.routes = [kept];
  assert.match(text(coachFacts({ comp, stats, analysis }).pivot), /No reported pivot/);
});

test("server briefs accept only distinct IDs from this exact request and send no chat history", async t => {
  const facts = [{ id: "pair", text: "A recorded pair." }, { id: "scope", text: "A qualification." }];
  const signal = new AbortController().signal;
  const ask = () => generateBrief({ apiBase: "/api", facts, topic: "risk", signal });
  let result = { ids: ["scope", "pair"] };
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/explain");
    assert.equal(options.signal, signal);
    assert.deepEqual(JSON.parse(options.body), { topic: "risk", facts });
    return { ok: true, json: async () => result };
  });
  assert.deepEqual(await ask(), [facts[1], facts[0]]);
  for (result of [{ ids: [] }, { ids: ["pair", "pair"] }, { ids: ["fake"] }, { ids: ["pair"], text: "Invented" }])
    await assert.rejects(ask, /Invalid fact/);
});
