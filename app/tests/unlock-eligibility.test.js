import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildUnlocks, emptyGame, matchesForPlan, rankForGame, unlockState } from "../src/boardAdvice.js";
import { SONA, unlockFor } from "../src/unlocks.js";

const sera = "DA_Seraphine19_Indie", ahri = "DA_19_Ahri";
const carry = { sig: "Bodyguard Seraphine", lineup_ids: [sera, ahri], profile: { carry: sera }, fit: 50 };
const support = { sig: "Seraphine support", lineup_ids: [ahri, sera], profile: { carry: ahri }, fit: 20 };
// A champion present only in another variant must not disqualify the actual lineup.
const alternate = { sig: "Ahri", lineup_ids: [ahri], board: [{ id: ahri, carry: true }, { id: sera }] };
const late = { ...emptyGame, stage: "3-2" };

test("the Stage 2 carousel cuts off both Seraphine carries and support slots", () => {
  const pool = [carry, support, alternate];
  const early = { ...emptyGame, stage: "2-3" };
  assert.equal(unlockState(ahri, early), "unlocked");
  assert.equal(unlockState(sera, early), "achievable");
  assert.match(buildUnlocks(carry, early)[0].requirement, /4 times.*carousel/);
  assert.equal(rankForGame(pool, early).length, 3);
  for (const stage of ["2-4", "3-2"]) {
    const game = { ...emptyGame, stage };
    assert.equal(unlockState(sera, game), "missed");
    assert.equal(buildUnlocks(support, game)[0].expired, true);
    assert.deepEqual(rankForGame(pool, game).map(c => c.sig), [alternate.sig]);
    assert.deepEqual(rankForGame([{ board: alternate.board }], game), []);
  }
});

test("a completed quest survives the deadline without granting an owned-unit bonus", () => {
  const game = { ...late, unlocked: [sera] };
  assert.deepEqual(buildUnlocks(carry, game), []);
  const [{ match }] = rankForGame([carry], game);
  assert.deepEqual(match.keep, []);
  assert.equal(match.factors.units, 0);
  const owned = { ...late, owned: [sera], missed: [sera] };
  assert.equal(unlockState(sera, owned), "unlocked");
  assert.deepEqual(rankForGame([carry], owned)[0].match.keep, [sera]);
});

test("item focus and a preferred target cannot restore a missed lineup", () => {
  const gear = { buff: { n: 60, holders: [{ id: ahri, n: 60 }] } };
  const blocked = { ...support, item_uses: gear };
  const allowed = { ...alternate, item_uses: gear };
  const meta = { buff: { recipe: [{ id: "tear" }, { id: "tear" }] } };
  for (const items of [["tear", "tear"], ["buff"]]) {
    const game = { ...late, items };
    const rank = comps => matchesForPlan(rankForGame(comps, game, meta, "buff", blocked.sig), game, "buff");
    assert.deepEqual(rank([blocked, allowed]).map(c => c.sig), [allowed.sig]);
    assert.deepEqual(rank([blocked]), []);
  }
});

test("unlocking either Akali excludes the opposite form even before purchase", () => {
  const kda = "DA_AkaliKDA19", td = "DA_Akali_TrueDamage19";
  for (const [id, other] of [[kda, td], [td, kda]]) {
    const game = { ...emptyGame, unlocked: [id] };
    const comp = { lineup_ids: [ahri, other] };
    assert.equal(unlockState(other, game), "missed");
    assert.equal(buildUnlocks(comp, game)[0].blocked, true);
    assert.deepEqual(rankForGame([comp], game), []);
    assert.equal(unlockState(other, { ...emptyGame, contested: [id] }), "achievable");
  }
});

test("every Set 19 quest respects achievable, manually missed and confirmed states", () => {
  const reference = new URL("../../pipeline/reference/planner-set19.json", import.meta.url);
  const ids = Object.keys(JSON.parse(readFileSync(reference, "utf8")).codes).filter(unlockFor);
  assert.ok(ids.includes(SONA));
  for (const id of ids) {
    const comp = { lineup_ids: [ahri, id] };
    const missed = { ...emptyGame, missed: [id] };
    const unlocked = { ...emptyGame, unlocked: [id] };
    const [rule] = buildUnlocks(comp, emptyGame);
    assert.equal(rule.state, "achievable", id);
    assert.equal(rule.requirement, unlockFor(id).requirement, id);
    assert.equal(unlockState(id, missed), "missed", id);
    assert.equal(buildUnlocks(comp, missed)[0].blocked, true, id);
    assert.deepEqual(rankForGame([comp], missed), [], id);
    assert.equal(unlockState(id, unlocked), "unlocked", id);
    assert.deepEqual(buildUnlocks(comp, unlocked), [], id);
    assert.equal(rankForGame([comp], unlocked).length, 1, id);
  }
});

test("progress carries through stage changes and respects both parts of Sona’s quest", () => {
  const early = { ...emptyGame, rerolls: "3", stage: "2-3" };
  assert.match(buildUnlocks(carry, early)[0].requirement, /1 more reroll before/);
  assert.equal(unlockState(sera, { ...late, rerolls: "3" }), "missed");
  assert.equal(unlockState(sera, { ...late, rerolls: "4" }), "unlocked");
  assert.equal(rankForGame([{ profile: { carry: sera } }], late).length, 0);
  const sona = { lineup_ids: [SONA], profile: { carry: SONA } };
  const game = { ...late, level: "9", inspirations: "20" };
  assert.match(buildUnlocks(sona, game)[0].requirement, /Collab complete.*level 10/);
  assert.equal(unlockState(SONA, { ...game, level: "10" }), "unlocked");
  assert.equal(unlockState(SONA, { ...game, level: "10", missed: [SONA] }), "missed");
  const partial = { ...game, level: "10", inspirations: "19" };
  assert.equal(buildUnlocks(sona, partial)[0].requirement, "1 more Collab Inspiration in player combat.");
});

test("optional quest routes avoid champions marked missed", () => {
  const comp = { lineup_ids: ["DA_Lulu19", "DA_Aphelios19"] };
  const game = { ...emptyGame, missed: ["DA_Alune19", "DA_Kobuko19"] };
  const text = buildUnlocks(comp, game).map(u => u.requirement + " " + u.hint).join(" ");
  assert.match(text, /Yone/);
  assert.doesNotMatch(text, /Alune|Kobuko/);
});
