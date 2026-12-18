import test from "node:test";
import assert from "node:assert/strict";
import { pivotCopies, pivotGear } from "../src/pivotGear.js";

const uses = holders => ({
  n: Object.values(holders).reduce((a, b) => a + b, 0),
  holders: Object.entries(holders).map(([id, n]) => ({ id, n })),
});
const team = {
  n: 300, lineup_ids: ["tank", "carry"], profile: { carry: "carry" },
  board: [{ id: "tank", items: ["vest", "vest"] }, { id: "flex" }],
  item_uses: {
    vest: uses({ tank: 120 }), mana: uses({ carry: 80 }),
    mixed: uses({ tank: 15, carry: 120 }), DA_ThiefsGloves: uses({ carry: 28 }),
    flexOnly: uses({ flex: 200, tank: 0 }), shard: uses({ carry: 80 }),
  },
};

test("built copies have stable per-item keys and loose components are never suggested", () => {
  const game = { items: ["vest", "shard", "mana", "vest", "DA_Component_ChainVest", "TFT_Item_BFSword"] };
  const meta = { mana: { recipe: [{ id: "shard" }, { id: "shard" }] } };
  assert.deepEqual(pivotCopies(game, meta), [
    { id: "vest", key: "vest:0" }, { id: "mana", key: "mana:0" }, { id: "vest", key: "vest:1" },
  ]);
  assert.deepEqual(pivotGear(team, game, meta).unmatched, []);
  assert.deepEqual(pivotCopies({ items: ["DA_Component_BFSword", "TFT_Item_ChainVest"] }), []);
});

test("a retained holder keeps gear, sold holders release it, and stale assignments are ignored", () => {
  const game = { owned: ["tank", "out"], items: ["mixed", "mixed", "vest", "flexOnly"] };
  const holders = { "mixed:0": "tank", "mixed:1": "out", "vest:0": "gone" };
  const initial = structuredClone({ team, game, holders });
  const result = pivotGear(team, game, {}, holders);
  assert.deepEqual(result.moves.map(m => [m.key, m.kind, m.from?.id, m.to?.id]), [
    ["mixed:0", "stay", "tank", "tank"],
    ["mixed:1", "move", "out", "carry"],
    ["vest:0", "equip", undefined, "tank"],
    ["flexOnly:0", "missing", undefined, undefined],
  ]);
  assert.deepEqual(result.transfers, [
    { id: "mixed", holderId: "tank" }, { id: "mixed", holderId: "carry" }, { id: "vest", holderId: "tank" },
  ]);
  assert.deepEqual(result.unmatched, ["flexOnly"]);
  assert.deepEqual({ team, game, holders }, initial);
});

test("unsupported gear on a retained holder consumes its slots without assuming a remover", () => {
  const result = pivotGear(team, { owned: ["tank"], items: ["DA_ThiefsGloves", "vest", "mixed"] },
    {}, { "DA_ThiefsGloves:0": "tank" });
  assert.deepEqual(result.moves.map(m => m.kind), ["blocked", "full", "equip"]);
  assert.deepEqual(result.transfers, [{ id: "mixed", holderId: "carry" }]);
  assert.deepEqual(result.unmatched, ["DA_ThiefsGloves", "vest"]);
});

test("alternate recipients free up room for full-slot items and preserve each duplicate copy", () => {
  const result = pivotGear(team, { items: ["mixed", "DA_ThiefsGloves", "vest", "vest", "vest"] });
  assert.deepEqual(result.transfers.map(t => t.holderId), ["tank", "carry", "tank", "tank"]);
  assert.deepEqual(result.unmatched, ["vest"]);
});

test("duplicate evidence cannot override a one-per-champion rule or come from popular-item guesses", () => {
  const game = { items: ["vest", "vest"] };
  for (const meta of [{ unique: true }, { description: "[Unique - Only One Per Champion]" }]) {
    assert.deepEqual(pivotGear(team, game, { vest: meta }).unmatched, ["vest"]);
  }
  const fallback = { ...team, board: [{ ...team.board[0], popularItems: true }] };
  assert.deepEqual(pivotGear(fallback, game).unmatched, ["vest"]);
});
