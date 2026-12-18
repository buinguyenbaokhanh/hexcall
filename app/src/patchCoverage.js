import { rankingFloor } from "./rankingStats.js";

// A small region alone should never make a mature patch look new.
export const EARLY_BOARDS = 20000;

export function isEarlyPatch(manifest, stats) {
  const global = manifest.slices.find(s => s.id === "global-all");
  const total = global?.sample_size ?? (stats.slice_id === "global-all" ? stats.sample_size : null);
  return !manifest.is_synthetic && !!manifest.patch && total > 0 && total < EARLY_BOARDS;
}

export function previousGuides(manifest, archive) {
  if (!manifest?.previous_patch || manifest.is_synthetic || !manifest.tft_set
      || archive?.tft_set !== manifest.tft_set || archive.patch !== manifest.previous_patch
      || archive.patch === manifest.patch || !archive.guides) return null;
  return archive;
}

// Prefer a broader view of the same region, then the same rank globally,
// then global-all. Other regions are offered only on an exact signature match.
export function otherSamples(manifest, sig, source) {
  const [region, rank] = (source || "").split("-");
  const priority = s => s.id === region + "-all" ? 0 : s.id === "global-" + rank ? 1
    : s.id === "global-all" ? 2 : 3;
  return manifest.slices.filter(s => s.id !== source && s.guide_keys?.includes(sig))
    .sort((a,b) => priority(a) - priority(b) || b.sample_size - a.sample_size);
}

// The loaded data always wins over the lightweight manifest index. Remember
// attempted slices across refreshes in case an index changed during a deploy.
export function resolveGuide(pending, manifest, stats, active) {
  const { sig, sliceId: requested, tried = [] } = pending;
  const wanted = manifest.slices.find(s => s.id === requested);
  if (wanted && active !== requested && !tried.includes(requested)) return requested;
  if (Object.hasOwn(stats.comps, sig)) return active;
  const matches = otherSamples(manifest, sig, requested);
  const global = manifest.slices.find(s => s.id === "global-all");
  if (global && !global.guide_keys) matches.unshift(global); // Legacy publication
  return matches.find(s => s.id !== active && !tried.includes(s.id))?.id;
}

function readable(id = "") {
  return id.replace(/^DA_(?:\d+_)?/, "").replace(/\d+(?:_.*)?$/, "")
    .replaceAll("_", " ").replace(/([a-z])([A-Z])/g, "$1 $2");
}

export function patchRow(sig, stats, archive) {
  const [trait, carry] = sig.split(" :: ");
  const guide = Object.hasOwn(archive?.guides || {}, sig) ? archive.guides[sig] : null;
  const count = stats.emerging_comps?.[sig]?.n;
  const floor = rankingFloor(stats);
  const ranked = Object.hasOwn(stats.comps, sig);
  const n = !ranked && Number.isInteger(count) && count > 0 && count < floor ? count : null;
  const name = stats.comp_names?.[sig] || guide?.name ||
    [stats.trait_names?.[trait] || readable(trait), stats.champion_names?.[carry] || readable(carry)].filter(Boolean).join(" ");
  return { sig, name, carry: guide?.carry || carry, n, floor, guide, ranked };
}

export function patchLists(stats, archive, saved) {
  const row = sig => patchRow(sig, stats, archive);
  const emerging = Object.keys(stats.emerging_comps || {}).map(row).filter(r => r.n)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const historical = Object.keys(archive?.guides || {}).map(row).sort((a, b) => a.name.localeCompare(b.name));
  const waiting = [...saved].filter(sig => typeof sig === "string" && !Object.hasOwn(stats.comps, sig)).map(row);
  return { emerging, historical, waiting };
}
