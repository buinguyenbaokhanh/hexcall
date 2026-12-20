import test from "node:test";
import assert from "node:assert/strict";
import { pivotGear } from "../src/pivotGear.js";

const on = id => ({ n: 50, holders: [{ id, n: 50 }] });
const comp = {
  lineup_ids: ["lucian", "jinx", "tank"], profile: { carry: "jinx" },
  item_uses: {
    bow: on("jinx"), crit: on("jinx"), shred: on("lucian"),
    mana: on("jinx"), sword: on("jinx"), vest: on("tank"), DA_ThiefsGloves: on("lucian"),
  },
};
const game = { owned: ["lucian", "tank", "temp"], items: ["bow", "crit", "shred"] };
const holders = { "bow:0": "lucian", "crit:0": "lucian", "shred:0": "lucian" };

test("one remover frees the whole set, including any re-equipped item", () => {
  for (const removers of [undefined, "", "0", -1, "1.5", "bad"]) {
    const plan = pivotGear(comp, { ...game, removers }, {}, holders);
    assert.deepEqual(plan.moves.map(m => m.kind), ["blocked", "blocked", "stay"]);
    assert.deepEqual(plan.removeFrom, []);
  }
  const plan = pivotGear(comp, { ...game, removers: "1" }, {}, holders);
  assert.deepEqual(plan.removeFrom, ["lucian"]);
  assert.deepEqual(plan.moves.map(m => [m.from.id, m.kind, m.to.id, m.remover]), [
    ["lucian", "move", "jinx", true], ["lucian", "move", "jinx", true],
    ["lucian", "stay", "lucian", true],
  ]);
  assert.deepEqual(plan.unmatched, []);
});

test("one remover goes to the best retained source, never a sold or stale holder", () => {
  const input = { ...game, items: ["shred", "bow", "crit", "mana", "vest"], removers: "1" };
  const equipped = { ...holders, "shred:0": "tank", "mana:0": "temp", "vest:0": "gone" };
  const result = pivotGear(comp, input, {}, equipped);
  assert.deepEqual(result.removeFrom, ["lucian"]);
  assert.deepEqual(result.moves.map(m => m.kind), ["blocked", "move", "move", "move", "equip"]);
  assert.deepEqual(result.moves.filter(m => m.remover).map(m => m.id), ["bow", "crit"]);
  assert.deepEqual(result.unmatched, ["shred"]);
});

test("full destinations still block transfers and spare removers are conserved", () => {
  const input = { ...game, owned: comp.lineup_ids, items: ["bow", "crit", "mana", "shred", "sword"], removers: "2" };
  const equipped = { "bow:0": "jinx", "crit:0": "jinx", "mana:0": "jinx",
    "shred:0": "lucian", "sword:0": "tank" };
  const result = pivotGear(comp, input, {}, equipped);
  assert.deepEqual(result.removeFrom, []);
  assert.deepEqual(result.moves.map(m => m.kind), ["stay", "stay", "stay", "stay", "blocked"]);
  assert.equal(result.transfers.length, 4);
});

test("reciprocal three-slot items need a remover for each occupied champion", () => {
  const input = { ...game, owned: comp.lineup_ids, items: ["DA_ThiefsGloves", "bow", "crit", "mana"] };
  const equipped = { "DA_ThiefsGloves:0": "jinx", "bow:0": "lucian", "crit:0": "lucian", "mana:0": "lucian" };
  const one = pivotGear(comp, { ...input, removers: 1 }, {}, equipped);
  assert.deepEqual(one.removeFrom, []);
  assert.equal(one.transfers.length, 0);
  const two = pivotGear(comp, { ...input, removers: 2 }, {}, equipped);
  assert.deepEqual(two.removeFrom, ["lucian", "jinx"]);
  assert.deepEqual(two.transfers.map(t => t.holderId), ["lucian", "jinx", "jinx", "jinx"]);
});
