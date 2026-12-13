import assert from "node:assert/strict";
import test from "node:test";
import { metricColor, normalize, playstyle, selectComps } from "../src/compRanking.js";

const teams = [
  { sig: "a", name: "Kai’Sa", search: normalize("Kai’Sa Defender"), tier: "S", style: "Level 9", n: 200, avg_placement: 3.5 },
  { sig: "b", name: "Ashe", search: normalize("Ashe Defender"), tier: "A", style: "Reroll", n: 700, avg_placement: 3.8 },
  { sig: "c", name: "Lux", search: normalize("Lux Invoker"), tier: "S", style: "Level 9", n: 300, avg_placement: 3.5 },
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
  assert.equal(playstyle({ levels: [{ level: 7, pct: 0.2 }, { level: 9, pct: 0.8 }] }), "Level 9");
  assert.equal(playstyle({}), "");
});

test("performance colours reward lower placement and higher rates, while play rate measures demand", () => {
  for (const [key, weak, even, strong] of [
    ["avg_placement", 5, 4.5, 4], ["win_rate", .09, .125, .16], ["top4_rate", .40, .50, .60],
  ]) {
    assert.equal(metricColor(key, weak), "#ff646f");
    assert.equal(metricColor(key, even), "#ffe17c");
    assert.equal(metricColor(key, strong), "#adf76c");
  }
  assert.match(metricColor("win_rate", .132), /^color-mix/);
  assert.equal(metricColor("play_rate", .03), "#ff855e");
  assert.equal(metricColor("win_rate", null), "var(--dim)");
});

test("search puts named comps before flex picks and ignores punctuation in K/DA", () => {
  const rows = [
    { sig: "one", n: 200, name: "Disco", avg_placement: 3, search: "disco kda sona" },
    { sig: "two", n: 220, name: "K/DA Sona", avg_placement: 4, search: "kda sona" },
  ];
  const options = { minimum: 0, sort: { key: "avg_placement", asc: true } };
  for (const query of ["KDA", "K/DA", "kda sona", "Sona"]) {
    assert.equal(selectComps(rows, { ...options, query })[0].sig, "two");
  }
  assert.equal(playstyle({ levels: [{ level: 10, pct: 1 }] }), "Level 10 Cap");
});
