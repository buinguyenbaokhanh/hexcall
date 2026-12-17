import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collabGroups, collabOptions, confirmedCollab } from "../src/collabGroups.js";
import { SONA, unlockFor } from "../src/unlocks.js";

const json = name => JSON.parse(readFileSync(new URL("../../" + name + ".json", import.meta.url), "utf8"));

test("a trio reveals additional Collab members only if every matching roster includes them", () => {
  const trio = ["DA_Elise19", "DA_Karthus19", "DA_Qiyana19"];
  const extra = ["DA_19_Ahri", "DA_KSante19"];
  assert.deepEqual(confirmedCollab([...trio, ...extra, "DA_Leona19"]), {
    members: [...trio, ...extra], ambiguous: false,
  });
  const shared = ["DA_Gnar19", "DA_Gragas19", "DA_Qiyana19"];
  assert.deepEqual(confirmedCollab([...shared, "DA_Elise19"]), { members: shared, ambiguous: true });
});

test("all 40 lobby groups use distinct Set 19 champions and exclude Sona", () => {
  const { champions } = json("pipeline/reference/set19");
  const ids = collabOptions([]);
  assert.equal(collabGroups.length, 40);
  assert.equal(new Set(collabGroups.map(group => [...group].sort().join(","))).size, 40);
  assert.equal(ids.size, 55);
  assert.ok(!ids.has(SONA));
  for (const group of collabGroups) {
    assert.ok(group.length === 5 || group.length === 6);
    assert.equal(new Set(group).size, group.length);
    for (const id of group) assert.ok(champions[id], id);
  }
});

test("each lobby can activate Collab with three ordinary 1- or 2-cost units", {
  skip: Number(json("data/manifest").tft_set) !== 19,
}, () => {
  const catalogue = json("data/champion-meta");
  for (const id of collabOptions([])) assert.ok(catalogue[id], id);
  for (const group of collabGroups) {
    const early = group.filter(id => catalogue[id].cost <= 2 && !unlockFor(id));
    assert.ok(early.length >= 3, group.join(", "));
    for (const a of group) for (const b of group) {
      if (a === b) continue;
      const options = collabOptions([a, b]);
      assert.ok(!options.has(a) && !options.has(b));
      for (const c of group) if (c !== a && c !== b) assert.ok(options.has(c), c);
    }
  }
});

test("the picker keeps every matching group until the trio identifies one", () => {
  const pair = ["DA_Elise19", "DA_Karthus19"];
  assert.deepEqual(collabOptions(pair), new Set([
    "DA_Qiyana19", "DA_KSante19", "DA_19_Ahri", "DA_Kayn19", "DA_Malzahar19", "DA_Jhin19",
  ]));
  assert.deepEqual(collabOptions([...pair, "DA_Qiyana19"]), new Set(["DA_KSante19", "DA_19_Ahri"]));
  assert.deepEqual(collabOptions([...pair, "DA_Kayn19"]), new Set(["DA_Malzahar19", "DA_Jhin19"]));
  assert.deepEqual(collabOptions([...pair, "DA_Kayn19", "DA_Qiyana19"]), new Set());
});

test("malformed, repeated or incompatible picks never produce a valid next step", () => {
  for (const invalid of [
    null, "DA_Elise19", {}, [""], new Array(1), [SONA], ["DA_Ziggs19"], ["TFT16_Elise"],
    ["DA_Elise19", "DA_Elise19"], ["DA_Elise19", "DA_Taric19"],
  ]) assert.deepEqual(collabOptions(invalid), new Set());
});
