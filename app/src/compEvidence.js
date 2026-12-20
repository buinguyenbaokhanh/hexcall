import { SMALL_SAMPLE } from "./rankingStats.js";

// Older snapshots publish fractions rounded to four decimal places. Only
// recover a count when exactly one integer could have produced that fraction.
function countFor(n, rate, reported) {
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  if (Number.isInteger(reported) && reported >= 0 && reported <= n) return reported;
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) return null;
  const min = Math.max(0, Math.ceil(n * (rate - .00005) - 1e-9));
  const max = Math.min(n, Math.floor(n * (rate + .00005) + 1e-9));
  return min === max ? min : null;
}

const counts = { win_rate: "wins", top4_rate: "top4" };
export function compCount(comp, key) {
  return countFor(comp.n, comp[key], comp[counts[key]]);
}

// Format from the same numerator as the placement histogram. Keep published
// values for sorting and scoring so a display change never changes rankings.
export function compRate(comp, key) {
  const count = compCount(comp, key);
  return count == null ? comp[key] : count / comp.n;
}

// A trait's overall active rate can cover many different counts.
export function modalTrait(trait, total) {
  const row = trait?.levels?.find(l => l.units === trait.units);
  if (!row) return null;
  return { ...row, pct: total > 0 && row.n != null ? row.n / total : row.pct };
}

export function reportedLevels(comp, view) {
  const n = view?.boards ?? comp.n;
  const levels = view?.level_curve ?? (n === comp.n && view?.carry_changed == null ? comp.levels : null) ?? [];
  return levels.map(l => {
    const count = countFor(n, l.pct, l.n);
    return { ...l, n: count, pct: count == null ? l.pct : count / n,
      all: count != null && count === n };
  });
}

// The guide file only decorates the most common items and a few holders.
// Extend the paged item browser from the same comp's complete results. Even
// when the board totals match, augment cuts must use their own evidence.
export function reportedItems(comp, view) {
  const top = view.top_items || [];
  if (!comp?.item_uses || !view.boards || comp.n !== view.boards || view.carry_changed != null) return top;
  const rows = new Map(top.map(item => [item.id, item]));
  for (const [id, use] of Object.entries(comp.item_uses)) {
    if (!(use?.n > 0)) continue;
    const item = rows.get(id);
    if (!item) {
      rows.set(id, { ...use, id });
    } else if (item.n === use.n && item.avg === use.avg) {
      const holders = new Map((item.holders || []).map(h => [h.id, h]));
      for (const h of use.holders || []) if (!holders.has(h.id)) holders.set(h.id, h);
      rows.set(id, { ...item, holders: [...holders.values()] });
    }
  }
  return [...rows.values()].sort((a, b) => b.n - a.n);
}

// Suppressed levels still count toward the denominator. Never scale the
// remaining bars up to 100%, or round "nearly all" into a claim about everyone.
export function unreportedBoards(levels, n) {
  if (!levels.length || levels.some(l => l.n == null)) return null;
  return Math.max(0, n - levels.reduce((sum, l) => sum + l.n, 0));
}

export function levelPercent(share, all = false) {
  if (all) return "100.0%";
  if (share >= .9995) return share >= 1 ? "≈100%" : ">99.9%";
  return (100 * share).toFixed(1) + "%";
}

export const LATE_AT_NINE = .8;
export const LATE_AT_TEN = .3;

export function sampleEvidence(comp) {
  const levels = reportedLevels(comp);
  // Include level 11 in both thresholds. Prefer exact counts to rounded
  // shares and keep omitted levels in the denominator.
  const shareFrom = level => {
    const rows = levels.filter(l => l.level >= level);
    return rows.every(l => l.n != null) && comp.n > 0
      ? rows.reduce((sum, l) => sum + l.n, 0) / comp.n
      : Math.round(rows.reduce((sum, l) => sum + l.pct, 0) * 10000) / 10000;
  };
  const useTen = shareFrom(10) >= LATE_AT_TEN;
  const skewed = shareFrom(9) >= LATE_AT_NINE || useTen;
  const small = comp.n > 0 && comp.n < SMALL_SAMPLE;
  const total = comp.n?.toLocaleString("en-US");
  const relevant = levels.filter(l => l.level >= (useTen ? 10 : 9));
  const tenOnly = useTen && relevant.some(l => l.level === 10 && l.all);
  const all = relevant.length > 0 && relevant.every(l => l.n != null)
    && relevant.reduce((n, l) => n + l.n, 0) === comp.n;
  const shareText = levelPercent(relevant.reduce((n, l) => n + l.pct, 0), all);
  const level = useTen ? (relevant.some(l => l.level > 10) ? "10+" : "10") : "9+";
  const label = tenOnly ? "Lv. 10 Only" : skewed ? shareText + " Lv. " + level : small ? "Small Sample" : "";
  const hint = skewed ? (all ? "All " + total : shareText) + " finished at Lv. " + level
    : small ? "Small sample · " + total + " boards" : "";
  const reason = skewed ? (all ? "All " + total + " boards" : shareText + " of boards")
    + " finished at level " + (level === "10" ? "10." : (useTen ? "10" : "9") + " or higher.") : "";
  const caution = [reason, small && "Small sample. Results can shift as more games come in."].filter(Boolean).join(" ");
  return { label, hint, reason, caution, tenOnly, small, skewed };
}
