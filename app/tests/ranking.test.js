import assert from "node:assert/strict";
import test from "node:test";
import { normalize, playstyle, selectComps } from "../src/compRanking.js";

const teams = [
  { sig: "a", name: "Kai’Sa", search: normalize("Kai’Sa Defender"), tier: "S", style: "Fast 9", n: 200, avg_placement: 3.5 },
  { sig: "b", name: "Ashe", search: normalize("Ashe Defender"), tier: "A", style: "Reroll", n: 700, avg_placement: 3.8 },
  { sig: "c", name: "Lux", search: normalize("Lux Invoker"), tier: "S", style: "Fast 9", n: 300, avg_placement: 3.5 },
];
const select = (filters) => selectComps(teams, {
  query: "", minimum: 0, sort: { key: "avg_placement", asc: true }, ...filters,
}).map((r) => r.sig);

test("search matches multiple words and both forms of apostrophe", () => {
  assert.deepEqual(select({ query: " defender  KAI'SA " }), ["a"]);
  assert.deepEqual(select({ query: "kaisa invoker" }), []);
});

test("sorting resolves placement ties by sample size and preserves source order", () => {
  assert.deepEqual(select({}), ["c", "a", "b"]);
  assert.deepEqual(select({ sort: { key: "n", asc: false } }), ["b", "c", "a"]);
  assert.deepEqual(teams.map((t) => t.sig), ["a", "b", "c"]);
});

test("style, sample floor, tier and saved filters intersect", () => {
  assert.deepEqual(select({ minimum: 300, tier: "S", saved: new Set(["b", "c"]) }), ["c"]);
  assert.deepEqual(select({ style: "Reroll", saved: new Set(["c"]) }), []);
  assert.deepEqual(select({ saved: new Set() }), []);
});

test("a reroll comp can finish at level nine", () => {
  assert.equal(playstyle({ profile: { reroll: true, finish_level: 9 } }), "Reroll");
  assert.equal(playstyle({ levels: [{ level: 7, pct: 0.2 }, { level: 9, pct: 0.8 }] }), "Fast 9");
  assert.equal(playstyle({}), "");
});
