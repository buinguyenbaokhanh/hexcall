// Each final board contributes to exactly one trait/carry group. Use the
// loaded sample before list filters, never the rounded play rates or archive.
const count = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => count(n) && n > 0;
export const rankingFloor = stats => positive(stats?.min_comp_boards) ? stats.min_comp_boards : 200;
export const emergingFloor = stats => positive(stats?.min_emerging_boards) ? stats.min_emerging_boards : 50;

export function coveragePercent(n, total) {
  if (!positive(total) || !count(n) || n > total) return null;
  const value = (100 * n / total).toFixed(1);
  if (n && value === "0.0") return "<0.1%";
  if (n < total && value === "100.0") return ">99.9%";
  return value + "%";
}

export function rankingCoverage(stats) {
  const total = stats?.sample_size;
  if (!positive(total) || !stats.comps || Array.isArray(stats.comps)) return null;
  const groups = Object.values(stats.comps);
  if (groups.some(g => !positive(g?.n))) return null;
  const ranked = groups.reduce((sum, g) => sum + g.n, 0);
  if (ranked > total) return null;
  const floor = rankingFloor(stats), discovery = emergingFloor(stats);
  const excluded = total - ranked;
  const result = { total, ranked, excluded, floor, discovery, comps: groups.length,
    percent: coveragePercent(ranked, total), emerging: null, below: null };

  // Older snapshots can omit small groups entirely, or report lower bounds
  // from public trends. Never turn a residual into an exact third category.
  if (!stats.emerging_comps || discovery >= floor) return result;
  const emerging = Object.entries(stats.emerging_comps);
  if (emerging.some(([sig, g]) => Object.hasOwn(stats.comps, sig)
      || !positive(g?.n) || g.n < discovery || g.n >= floor)) return result;
  const boards = emerging.reduce((sum, [, g]) => sum + g.n, 0);
  const partial = emerging.some(([, g]) => g.partial);
  if (boards > excluded) return result;
  result.emerging = { boards, comps: emerging.length, partial };
  const below = stats.below_emerging;
  if (!partial && count(below?.boards) && count(below.comps) && below.comps <= below.boards
      && below.boards <= below.comps * (discovery - 1) && boards + below.boards === excluded) {
    result.below = { boards: below.boards, comps: below.comps };
  }
  return result;
}

// Descriptive sample-size bands use the existing small-sample and
// consistency thresholds. They have no effect on tiers or recommendations.
export const SMALL_SAMPLE = 300;
export const LARGE_SAMPLE = 500;
export function sampleConfidence(n) {
  if (!positive(n)) return null;
  return n < SMALL_SAMPLE ? "Limited" : n < LARGE_SAMPLE ? "Moderate" : "High";
}

// The publisher reports a standard error for *mean placement* only.
// A selected augment must never inherit uncertainty from the full sample.
export function placementInterval(comp, view) {
  const same = !view || (view.carry_changed == null && (view.boards ?? comp.n) === comp.n);
  const source = same ? comp : view;
  const n = same ? comp.n : view.boards;
  const { avg_placement: mean, stderr: se } = source;
  if (!positive(n) || n < 2 || !Number.isFinite(mean) || mean < 1 || mean > 8
      || !Number.isFinite(se) || se < 0) return null;
  const error = 1.96 * se;
  return Math.max(1, mean - error).toFixed(2) + "–" + Math.min(8, mean + error).toFixed(2);
}
