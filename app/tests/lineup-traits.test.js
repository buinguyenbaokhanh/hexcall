import assert from "node:assert/strict";
import test from "node:test";
import { sharedTraits } from "../src/lineupTraits.js";

test("each champion contributes once and incomplete data cannot inflate a trait", () => {
  const roster = {
    a: { name: "A", traits: ["Jazz", "Jazz", "Manager"] },
    b: { name: "B", traits: ["Jazz", "Manager"] },
    c: { name: "C", traits: ["Jazz", "Slayer"] },
    d: { name: "D" },
  };
  assert.deepEqual(sharedTraits(["a", "a", "b", "c", "d", "missing"], roster, "Manager"), [
    { name: "Manager", names: ["A", "B"], main: true },
    { name: "Jazz", names: ["A", "B", "C"], main: false },
  ]);
  assert.deepEqual(sharedTraits(["a", "a"], roster), []);
  assert.deepEqual(sharedTraits(undefined, roster), []);
});
