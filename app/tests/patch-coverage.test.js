import test from "node:test";
import assert from "node:assert/strict";
import { isEarlyPatch, previousGuides, otherSamples, resolveGuide, patchLists } from "../src/patchCoverage.js";

const sig = "DA_KDA19 :: DA_Sona19";
const sample = (id, count, keys = [sig]) => ({ id, sample_size: count, guide_keys: keys });
const manifest = {
  patch: "19.2", tft_set: 19, previous_patch: "19.1",
  slices: [sample("global-all", 9744), sample("sg2-all", 5000), sample("global-apex", 4111), sample("kr-all", 6500, [])],
};
const archive = { patch: "19.1", tft_set: 19, guides: { [sig]: { name: "K/DA Sona", n: 302 } } };

test("the early indicator uses global coverage, never a smaller selected sample", () => {
  assert.equal(isEarlyPatch(manifest, {}), true);
  for (const n of [20000, 129032])
    assert.equal(isEarlyPatch({ ...manifest, slices: [sample("global-all", n)] }, { sample_size: 5000 }), false);
  assert.equal(isEarlyPatch({ ...manifest, is_synthetic: true }, {}), false);
});

test("archives must match the manifest and set, and never supply current counts", () => {
  assert.equal(previousGuides(manifest, archive), archive);
  for (const patch of [{ patch: "19.2" }, { patch: "19.0" }, { tft_set: 18 }])
    assert.equal(previousGuides(manifest, { ...archive, ...patch }), null);
  const saved = new Set([sig]);
  const stats = { comps: {}, emerging_comps: { another: { n: 96 } } };
  const rows = patchLists(stats, archive, saved);
  assert.equal(rows.waiting[0].name, "K/DA Sona");
  assert.equal(rows.waiting[0].n, null);
  assert.equal(rows.historical[0].guide.n, 302);
  assert.equal(rows.emerging[0].sig, "another");
  stats.emerging_comps[sig] = { n: 199 };
  assert.equal(patchLists(stats, archive, saved).emerging[0].n, 199);
  stats.comps[sig] = { n: 200 };
  const next = patchLists(stats, archive, saved);
  assert.equal(next.waiting.length, 0);
  assert.equal(next.emerging.length, 1);
  assert.deepEqual([...saved], [sig]);
});

test("shared links prefer exact sample, then verified alternatives with the exact carry and trait", () => {
  const stats = { comps: { [sig]: {} } };
  const pending = { sig, sliceId: "sg2-apex" };
  assert.equal(resolveGuide(pending, manifest, stats, "global-all"), "global-all");
  assert.equal(resolveGuide({ ...pending, sliceId: "sg2-all" }, manifest, stats, "global-all"), "sg2-all");
  assert.deepEqual(otherSamples(manifest, sig, "sg2-apex").map(s => s.id), ["sg2-all", "global-apex", "global-all"]);
  assert.equal(resolveGuide({ sig, sliceId: "kr-all" }, manifest, { comps: {} }, "kr-all"), "global-all");
  assert.equal(resolveGuide({ sig: "unknown", sliceId: "kr-all" }, manifest, { comps: {} }, "kr-all"), undefined);
  assert.equal(resolveGuide({ sig: "toString" }, manifest, { comps: {} }, "global-all"), undefined);
});

test("unindexed and out-of-date manifests do not send a shared link in a refresh loop", () => {
  const legacy = { ...manifest, slices: [{ id: "sg2-all" }, { id: "global-all" }] };
  const req = { sig, sliceId: "sg2-all" };
  assert.equal(resolveGuide(req, legacy, { comps: {} }, "sg2-all"), "global-all");
  assert.equal(resolveGuide({ ...req, tried: ["sg2-all"] }, legacy, { comps: {} }, "global-all"), undefined);
  const tried = ["sg2-all", "global-all", "global-apex"];
  assert.equal(resolveGuide({ ...req, tried }, manifest, { comps: {} }, "kr-all"), undefined);
});
