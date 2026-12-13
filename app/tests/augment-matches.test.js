import assert from "node:assert/strict";
import test from "node:test";
import { augmentMatches } from "../src/augmentMatches.js";

const itemMeta = {
  tear: { name: "Tear of the Goddess" },
  staff: { name: "Archangel’s Staff", recipe: [{ id: "tear" }, { id: "rod" }] },
  spark: { name: "Ionic Spark" }, other: { name: "Other Item" },
};
const traitMeta = {
  band: { name: "Ionic Spark" }, "Ionic Spark": { name: "Ionic Spark" },
  backup: { name: "Backup" }, absent: { name: "Absent" },
};
const championMeta = { singer: { traits: ["Ionic Spark", "Backup"] } };
const stats = {
  items: { staff: { n: 12 }, spark: { n: 800 } },
  comps: {
    band: {
      profile: { finish_level: 9 }, lineup_ids: ["singer"],
      board: [{ id: "singer", items: ["staff"] }, { id: "sub", items: ["other"] }],
      traits: [{ name: "band" }, { name: "backup" }, { name: "absent" }],
    },
    second: {
      profile: { finish_level: 7, reroll: true },
      board: [{ id: "sub", items: ["other"] }], traits: [{ name: "absent" }],
    },
  },
};
const refs = { traits: ["band"], champions: ["singer"] };
const augmentMeta = {
  splash: { name: "Splash", description: "Ionic Spark champions gain a Tear Of The Goddess.", refs, variants: ["alt"] },
  alt: { name: "Alternate", refs },
  same: { name: "Splash", refs },
  first: { name: "First", refs },
  silver: { name: "First II+", refs },
  invalid: { name: "DA_Placeholder", refs },
  unrelated: { name: "Detached", refs: { traits: ["absent"], champions: ["singer"] } },
  charge: { name: "Charge", description: "Gain an Archangel's Staff." },
  rush: { name: "Rush", description: "Gain XP every turn." },
  roll: { name: "Roll", description: "Gain extra shop rerolls." },
  blank: { name: "Wildcard", description: "Gain a random item." },
};
const meta = { augmentMeta, championMeta, itemMeta, traitMeta };

test("augment ideas prefer references, visible lineup and component recipes without reporting rates", () => {
  const suggest = augmentMatches(stats, meta);
  assert.deepEqual(suggest("augments", "splash"), {
    items: ["tear", "staff"], traits: ["band", "backup"], augments: ["first"],
  });
  assert.deepEqual(suggest("traits", "Ionic Spark"), suggest("traits", "band"));
  assert.deepEqual(suggest("traits", "band").augments.slice(0, 2), ["splash", "first"]);
  assert.equal(suggest("items", "staff").augments[0], "charge");
  assert.deepEqual(suggest("items", "spark").augments, []);
});

test("effect-based suggestions follow the selected sample and do not force unrelated picks", () => {
  const suggest = augmentMatches(stats, { ...meta, fitScore: () => ({ score: 2 }) });
  assert.deepEqual(suggest("augments", "rush").items, ["staff"]);
  assert.deepEqual(suggest("augments", "roll").items, ["other"]);
  const empty = { items: [], traits: [], augments: [] };
  assert.deepEqual(suggest("augments", "blank"), empty);
  assert.deepEqual(suggest("augments", "unknown"), empty);
  assert.deepEqual(augmentMatches({}, meta)("augments", "rush"), empty);
  assert.deepEqual(augmentMatches()("traits", "band"), empty);
});
