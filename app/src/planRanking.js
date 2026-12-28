import { compRate, reportedLevels, sampleEvidence } from "./compEvidence.js";
import { emergingFloor } from "./rankingStats.js";

// A game's final trait can change when the player buys one last unit.
// Match directly against this lineup, never through a chain of neighbours.
// A single example isn't enough. Check recurring units across both samples.
function describe([sig, comp]) {
  const board = comp.board || [];
  const ids = new Set(comp.lineup_ids || []);
  const carry = comp.profile?.carry || board.find(u => u.carry)?.id;
  const core = new Set(board.filter(u => ids.has(u.id) && u.play_rate >= .5).map(u => u.id));
  return { sig, comp, ids, core, carry, late: sampleEvidence(comp).skewed };
}

function related(a, b) {
  if (a === b || !a.carry || a.carry !== b.carry || !a.core.has(a.carry) || !b.core.has(a.carry)) return false;
  const shared = [...a.ids].filter(id => b.ids.has(id));
  return Math.max(a.ids.size, b.ids.size) - shared.length <= 1
    && shared.filter(id => a.core.has(id) && b.core.has(id)).length >= 6;
}

function pooled(rows) {
  const n = rows.reduce((sum, { comp }) => sum + comp.n, 0);
  const weighted = value => rows.reduce((sum, { comp }) => sum + comp.n * value(comp), 0) / n;
  const top4 = weighted(c => compRate(c, "top4_rate"));
  return {
    n, mean: weighted(c => c.avg_placement), top4: Number.isFinite(top4) ? top4 : null,
    others: rows.slice(1).map(row => row.sig),
  };
}

// Players who survive longer can afford more levels. For a starting plan,
// shift any weight above 50% at level 9+ to reported lower-level finishes
// when they did worse. Leave suppressed boards at their original weight.
// This is a one-way sensitivity check, not an estimate of the cost of XP.
function levelAdjustment(comp, minimum) {
  const early = { n: 0, sum: 0 }, late = { n: 0, sum: 0 };
  for (const row of reportedLevels(comp)) {
    if (row.n == null || !Number.isFinite(row.avg) || !Number.isInteger(row.level)) return 0;
    const group = row.level >= 9 ? late : early;
    group.n += row.n;
    group.sum += row.n * row.avg;
  }
  if (early.n < minimum || late.n < minimum || early.n + late.n > comp.n) return 0;
  const excess = Math.max(0, late.n / comp.n - .5);
  return excess * Math.max(0, early.sum / early.n - late.sum / late.n);
}

// A conservative ordering for choosing a plan. This is a heuristic, never
// an estimated placement for attempts. Compute before filtering or saving.
// An easier variant can temper an exceptional finish, but the exceptional
// variant cannot make a struggling one look stronger.
export function planRankings(stats) {
  const entries = Object.entries(stats.comps || {}).map(describe);
  const rows = entries.map(entry => {
    const { sig, comp, late } = entry;
    const neighbours = entries.filter(other => related(entry, other));
    const group = neighbours.length ? pooled([entry, ...neighbours]) : null;
    const measured = Number.isFinite(comp.stderr) && comp.stderr >= 0;
    // With no published error, use the spread of uniform placements 1–8
    // for ranking only. Never manufacture a confidence interval from it.
    const margin = measured ? comp.stderr : comp.n > 0 ? Math.sqrt(5.25 / comp.n) : 0;
    const mean = comp.avg_placement ?? 9;
    // Once a player is ready for a late upgrade, compare the actual finishes
    // of those upgrades. Keep the related boards as context in the details.
    // Use the more conservative check without charging twice when the
    // related lineup already accounts for the weaker, earlier finishes.
    const adjustment = late ? 0 : levelAdjustment(comp, emergingFloor(stats));
    const base = late ? mean : Math.max(mean + adjustment, group?.mean ?? mean);
    const score = base + margin;
    return { sig, late, score, margin, measured, group, adjustment, n: comp.n };
  });
  rows.sort((a, b) => Number(a.late) - Number(b.late) || a.score - b.score
    || b.n - a.n || a.sig.localeCompare(b.sig, "en"));
  return new Map(rows.map((row, i) => [row.sig, { ...row, rank: i + 1 }]));
}

// Fit and explicit player choices take precedence in personalised lists.
// Old callers without sample context still have the historical placement.
export function comparePlans(a, b) {
  return a.plan && b.plan ? a.plan.rank - b.plan.rank
    : (a.avg_placement ?? 9) - (b.avg_placement ?? 9);
}

// Keep arrays follow the player's input order. An item advantage can
// offset selling a unit in the original score. A close call alone should
// never require selling an owned champion or changing an owned carry.
function sameCore(a, b) {
  const left = a.match?.keep || [], right = b.match?.keep || [];
  if (left.length !== right.length || !left.every((id, i) => id === right[i])) return false;
  if (!left.length) return true;
  const ownedCarry = comp => {
    const carry = comp.profile?.carry || comp.board?.find(u => u.carry)?.id;
    return left.includes(carry) ? carry : null;
  };
  return ownedCarry(a) === ownedCarry(b);
}

// Start in descending fit order within each item-coverage group. Treat a
// quarter of the smallest owned-unit weight as a close call. Anchor each
// band to its best fit: pairwise tolerances could chain unrelated scores
// together and make the result depend on the order of the input.
export function preferClosePlans(sorted, coverage, score, team) {
  if (!sorted.every(row => team(row).plan)) return sorted;
  const result = [];
  for (let i = 0; i < sorted.length;) {
    const best = sorted[i];
    let end = i + 1;
    while (end < sorted.length && coverage(best, sorted[end]) === 0
      && score(best) - score(sorted[end]) <= .25 && sameCore(team(best), team(sorted[end]))) end++;
    // Stable sort keeps the better assignment first within one comp.
    result.push(...sorted.slice(i, end).sort((a, b) => comparePlans(team(a), team(b))));
    i = end;
  }
  return result;
}
