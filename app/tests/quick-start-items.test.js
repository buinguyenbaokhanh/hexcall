import test from "node:test";
import assert from "node:assert/strict";
import { quickStartItems } from "../src/quickStartItems.js";

const tear = { id: "tear" }, rod = { id: "rod" }, glove = { id: "glove" };
const meta = {
  blue: { recipe: [tear, tear] }, cap: { recipe: [rod, rod] },
  gauntlet: { recipe: [rod, glove] }, shield: { recipe: [glove, glove] },
};
const carry = { id: "singer", carry: true, items: [
  { id: "blue", copies: 4 }, { id: "cap", copies: 3 },
  { id: "special", copies: 2 }, { id: "gauntlet", copies: 1 },
] };
const guard = { id: "guard", role: "Attack Tank", items: [{ id: "shield", copies: 11 }] };
const knight = { id: "knight", role: "Magic Tank", items: [{ id: "shield", copies: 7 }] };

test("priority counts both recipe slots across the carry's items and leaves out tank items", () => {
  const result = quickStartItems([carry, guard], ["guard"], carry, meta);
  assert.deepEqual(result.holders, [carry, guard]);
  assert.deepEqual(result.components.map(p => [p.id, p.uses]), [["tear", 8], ["rod", 7], ["glove", 1]]);
});

test("tank options follow the selected lineup and never borrow an off-board tank", () => {
  const roster = [carry, knight, guard, { id: "other", role: "Tank", items: [] }];
  assert.deepEqual(quickStartItems(roster, ["knight", "guard"], carry, meta).holders, [carry, guard]);
  assert.deepEqual(quickStartItems(roster, ["knight"], carry, meta).holders, [carry, knight]);
  assert.deepEqual(quickStartItems(roster, ["other"], null, meta), { holders: [], components: [] });
  assert.deepEqual(quickStartItems(roster, ["guard"], null, meta), { holders: [guard], components: [] });
});
