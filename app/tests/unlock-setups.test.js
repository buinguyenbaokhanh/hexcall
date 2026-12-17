import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { boardUnlocks, unlockFor, SONA, collabSetup } from "../src/unlocks.js";
import { collabGroups } from "../src/collabGroups.js";
import { TALIYAH, VLADIMIR, INSTRUMENT_HEX, questSlots, unlockSetup } from "../src/unlockSetups.js";

const load = path => JSON.parse(readFileSync(new URL("../../" + path + ".json", import.meta.url), "utf8"));
const manifest = load("data/manifest");
const roster = load("data/champion-meta");
const set19 = { skip: Number(manifest.tft_set) !== 19 };

test("every guide's temporary boards exclude the quest champion and other unnecessary unlocks", set19, t => {
  const verified = new Set();
  let checked = 0;
  for (const { id } of manifest.slices) {
    for (const { lineup_ids } of Object.values(load("data/" + id).comps)) {
      for (const rule of boardUnlocks(lineup_ids)) {
        const setup = unlockSetup(rule.id, lineup_ids, roster);
        if ([SONA, "DA_Pyke19", "DA_Seraphine19_Indie", "DA_Rakan19"].includes(rule.id)) {
          assert.equal(setup, null);
          continue;
        }
        assert.ok(setup, rule.name);
        assert.equal(setup.ids.length, setup.level);
        assert.equal(new Set(setup.ids).size, setup.level);
        assert.ok(setup.level >= rule.level);
        assert.ok(!setup.ids.includes(rule.id));
        const needsKobuko = ["Lulu", "Teemo", "Tristana"].includes(rule.name);
        assert.deepEqual(boardUnlocks(setup.ids).map(r => r.name), needsKobuko ? ["Kobuko"] : []);
        if (needsKobuko) assert.ok(setup.core.includes("DA_Ziggs19"));
        verified.add(rule.id);
        checked++;
      }
    }
  }
  t.diagnostic(checked + " guide prerequisites verified across " + verified.size + " different unlock setups");
  for (const rule of boardUnlocks(Object.keys(roster))) {
    const prep = unlockSetup(rule.id, [], roster);
    if (prep) {
      assert.equal(prep.ids.length, prep.level);
      assert.ok(prep.ids.every(id => roster[id]));
      assert.ok(!prep.ids.includes(rule.id));
    }
  }
});

test("temporary teams activate the required traits before buying the quest champion", set19, () => {
  const check = (id, minimum, ...traits) => {
    const prep = unlockSetup("DA_" + id + "19", [], roster);
    assert.ok(prep.core.filter(key => roster[key].traits.some(t => traits.includes(t))).length >= minimum, id);
  };
  check("Alune", 4, "Heartsteel", "Prodigy");
  check("Zac", 5, "Beach Pop", "Juggernaut");
  check("Kayle", 4, "Pentakill", "Swiftstriker");
  check("Taliyah", 3, "Beach Pop");
  check("Gwen", 3, "Ionic Spark");
  check("Thresh", 2, "Classical");
  check("Evelynn", 3, "K/DA", "Renegade");
  check("AkaliKDA", 6, "K/DA");
  check("Akali_TrueDamage", 3, "True Damage");
  check("Mordekaiser", 5, "Pentakill");
  for (const name of ["Janna", "Wukong", "LeeSin"]) {
    assert.ok(unlockSetup("DA_" + name + "19", [], roster).ids.includes("DA_Xayah19"));
  }
});

test("both orientations reserve the Beach Pop hex and put all five costs beside it", set19, () => {
  const team = unlockSetup(TALIYAH, [], roster);
  for (const mirrored of [true, false]) {
    const slots = questSlots(TALIYAH, team.ids, mirrored);
    assert.equal(slots[INSTRUMENT_HEX], null);
    assert.equal(slots.filter(Boolean).length, 8);
    const center = INSTRUMENT_HEX % 7;
    const neighbors = slots.filter((unit, index) => {
      const row = Math.floor(index / 7);
      const dx = (index % 7 - center) * (mirrored ? -1 : 1);
      return unit && (row === 1 ? Math.abs(dx) === 1 : (row === 0 || row === 2) && [0,1].includes(dx));
    });
    assert.deepEqual(neighbors.map(id => roster[id].cost).sort(), [1,2,3,4,5]);
    const vlad = questSlots(VLADIMIR, unlockSetup(VLADIMIR, [], roster).ids, mirrored);
    assert.equal(vlad.filter(Boolean).length, 8);
    assert.equal(vlad.slice(0,14).filter(Boolean).length, 1);
  }
});

test("every real Collab group has a legal opening trio through level 10", set19, () => {
  for (const group of collabGroups) {
    const picks = group.filter(id => !unlockFor(id) && roster[id].cost <= 2).slice(0, 3);
    for (let level = 4; level <= 10; level++) {
      const team = collabSetup(picks, level, [], roster);
      assert.equal(team.length, level);
      assert.deepEqual(team.slice(0,3), picks);
      assert.equal(new Set(team).size, level);
    }
  }
  assert.equal(collabSetup(["DA_Elise19", "DA_Karthus19", "DA_Taric19"], 7, [], roster), null);
});
