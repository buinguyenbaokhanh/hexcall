import assert from "node:assert/strict";
import test from "node:test";
import { lineupProfile, metricColor, normalize, playstyle, rankingContext, selectComps, styleOptions } from "../src/compRanking.js";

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

test("reroll costs follow the carry or a shared cost on the displayed board", () => {
  const meta = {
    one: { name: "One", cost: 1 }, two: { name: "Two", cost: 2 },
    other: { name: "Other", cost: 2 }, cap: { name: "Cap", cost: 5 },
  };
  const comp = {
    lineup_ids: ["two", "other", "cap"],
    profile: { carry: "cap", finish_level: 9, reroll: true, three_stars: ["One", "Two", "Other"] },
  };
  assert.equal(playstyle(comp, meta), "2-Cost Reroll");
  assert.deepEqual(lineupProfile(comp, meta).three_stars, ["Two", "Other"]);
  assert.equal(playstyle({ ...comp, lineup_ids: ["cap"] }, meta), "Level 9");
  assert.equal(playstyle({ ...comp, lineup_ids: Object.keys(meta) }, meta), "Mixed Reroll");
  assert.equal(playstyle({ profile: { ...comp.profile, carry: "one" } }, meta), "1-Cost Reroll");
  assert.equal(playstyle({ profile: comp.profile }), "Mixed Reroll");
  assert.equal(comp.profile.three_stars.length, 3);
});

test("ranges require a close pair of adjacent common finishes", () => {
  const levels = [{ level: 9, pct: .45 }, { level: 10, pct: .55 }];
  assert.equal(playstyle({ levels }), "Level 9–10");
  assert.equal(playstyle({ levels: [levels[0], { level: 7, pct: .44 }] }), "Level 9");
  assert.equal(playstyle({ levels: [levels[1], { level: 9, pct: .4499 }] }), "Level 10 Cap");
  assert.equal(playstyle({ levels: [{ level: 10, pct: 1 }], profile: { carry: "cap" } },
    { cap: { cost: 5 } }), "Legendary Cap");
  assert.equal(levels[0].level, 9);
});

test("categories distinguish broad samples from boards selected by a late finish", () => {
  const row = { n: 500, win_rate: .18, top4_rate: .55, levels: [{ level: 8, pct: .8 }] };
  assert.deepEqual(rankingContext(row), { category: "Consistent", caution: "" });
  assert.equal(rankingContext({ ...row, n: 499 }).category, "Situational");
  assert.equal(rankingContext({ ...row, levels: [] }).category, "Situational");
  const end = { ...row, n: 293, levels: [{ level: 10, pct: 1 }] };
  const result = rankingContext(end);
  assert.equal(result.category, "High Ceiling");
  assert.match(result.caution, /All 293 boards finished at level 10.*Small sample/);
  assert.equal(rankingContext({ ...end, win_rate: .125 }).category, "Situational");
  assert.equal(rankingContext({ ...row, levels: [{level: 9, pct: .61}, {level: 10, pct: .29}] }).category, "High Ceiling");
  assert.equal(rankingContext({ ...row, levels: [{level: 10, pct: .3}] }).category, "High Ceiling");
});

test("the general Reroll filter includes specific costs and respects the category", () => {
  const rows = teams.map((team, i) => ({ ...team, style: ["Level 8", "2-Cost Reroll", "Mixed Reroll"][i],
    category: i === 2 ? "Situational" : "Consistent" }));
  const filters = { minimum: 0, style: "Reroll", sort: { key: "avg_placement", asc: true } };
  assert.deepEqual(styleOptions(rows), ["Level 8", "Reroll", "2-Cost Reroll", "Mixed Reroll"]);
  assert.deepEqual(selectComps(rows, filters).map(r => r.sig), ["c", "b"]);
  assert.deepEqual(selectComps(rows, { ...filters, category: "Consistent" }).map(r => r.sig), ["b"]);
});
