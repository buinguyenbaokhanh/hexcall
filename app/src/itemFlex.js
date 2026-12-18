import { carryOf, lineup, lineupHolders, slotsNeeded } from "./boardAdvice.js";
import { holderOptionsFor } from "./itemCombinations.js";
import { comparePlans } from "./planRanking.js";

// Count a comp once regardless of how many champion/item pairs it reports.
// This measures possible homes for an item, not its pick rate or win rate.
export function itemReach(comps, itemId) {
  const teams = new Set(), units = new Set();
  for (const comp of comps) {
    for (const h of lineupHolders(comp, itemId)) {
      teams.add(comp.sig || comp);
      units.add(h.id);
    }
  }
  return { lineups: teams.size, holders: units.size };
}

// Both a new plan and its receipt include the same crafts. Reconstruct that
// loadout only once. Extra copies without assigned holders stay on the bench.
export function pivotItems({ plan, built = {}, source, craftId }) {
  const counts = { ...(plan ? plan.unused : built) };
  if (craftId && !plan) counts[craftId] = (counts[craftId] || 0) + 1;
  const items = plan ? [...plan.crafts, ...plan.equipped] : [];
  if (!plan) {
    for (const row of source.match?.gear || []) {
      if (counts[row.id] > 0) {
        items.push(row);
        counts[row.id]--;
      }
    }
  }
  for (const id of Object.keys(counts).sort()) {
    for (let i = 0; i < counts[id]; i++) items.push({ id, holder: null });
  }
  return items.map(({ id, holder }) => ({ id, holder }));
}

export function transfers(comp, items, keep, itemMeta) {
  const options = holderOptionsFor(comp, itemMeta);
  const slots = new Map(), copies = new Map(), candidates = new Map();
  const pending = [];
  let fixed = 0, base = 0;
  const moves = items.map(({ id, holder: from }, index) => {
    if (!candidates.has(id)) candidates.set(id, options({ id }));
    const choices = candidates.get(id);
    const move = { id, from, to: null, kind: choices.length ? "full" : "missing" };
    if (from && keep.includes(from.id)) {
      // A retained champion keeps their item and its occupied slots even if
      // the pairing isn't reported by the destination. Never assume a remover.
      const used = (slots.get(from.id) || 0) + slotsNeeded(id, itemMeta[id]);
      slots.set(from.id, used);
      const same = choices.find(c => c.holder.id === from.id);
      if (!same) return { ...move, kind: choices.length ? "blocked" : "missing" };
      const count = (copies.get(same) || 0) + 1;
      copies.set(same, count);
      if (used > 3 || count > Math.max(1, same.seen)) return move;
      fixed++;
      base += same.value;
      return { ...move, to: same.holder, kind: "stay" };
    }
    if (choices.length) pending.push({ index, choices });
    return move;
  });

  // Allocate constrained items first, then try alternate recipients. Limit
  // redundant identical copies and bound work for unusually large drafts.
  pending.sort((a, b) => a.choices.length - b.choices.length
    || b.choices[0].slots - a.choices[0].slots || b.choices[0].value - a.choices[0].value
    || a.choices[0].id.localeCompare(b.choices[0].id, "en"));
  const selected = [];
  let best = [], score = 0, visits = 0;
  function assign(at, value) {
    if (++visits > 1800 || selected.length + pending.length - at < best.length) return;
    if (selected.length > best.length || (selected.length === best.length && value > score)) {
      best = selected.slice();
      score = value;
    }
    if (at === pending.length) return;
    const { index, choices } = pending[at];
    for (const c of choices) {
      const used = slots.get(c.holder.id) || 0;
      const count = copies.get(c) || 0;
      if (used + c.slots > 3 || count >= Math.max(1, c.seen)) continue;
      slots.set(c.holder.id, used + c.slots);
      copies.set(c, count + 1);
      selected.push({ index, to: c.holder });
      assign(at + 1, value + c.value);
      selected.pop();
      slots.set(c.holder.id, used);
      copies.set(c, count);
    }
    // Skipping one interchangeable copy also skips the remaining copies.
    let next = at + 1;
    while (pending[next]?.choices === choices) next++;
    assign(next, value);
  }
  assign(0, 0);
  for (const { index, to } of best) {
    const move = moves[index];
    move.to = to;
    move.kind = move.from ? "move" : "equip";
  }
  return { moves, matched: fixed + best.length, stays: fixed, fit: base + score };
}

export function analysePivots({ source, comps, items, itemMeta = {} }) {
  if (!items.length || !source) return [];
  const before = lineup(source);
  const loadout = items.map(({ id, holder }) => ({
    id, holder: holder && before.includes(holder.id) ? holder : null,
  }));
  const routes = [];
  for (const comp of comps) {
    if (comp === source || (source.sig && comp.sig === source.sig)) continue;
    const after = lineup(comp);
    const drop = before.filter(id => !after.includes(id));
    const add = after.filter(id => !before.includes(id));
    if (!drop.length && !add.length) continue;
    const keep = before.filter(id => after.includes(id));
    const allocation = transfers(comp, loadout, keep, itemMeta);
    if (!allocation.matched) continue;
    routes.push({
      comp, keep, drop, add, ...allocation, swaps: drop.length + add.length,
      contested: !!comp.match?.blocked?.includes(carryOf(comp)),
      score: allocation.fit + (comp.match?.score ?? comp.fit ?? 0),
    });
  }
  return routes.sort((a, b) => b.matched - a.matched || Number(a.contested) - Number(b.contested)
    || a.swaps - b.swaps || b.stays - a.stays || b.score - a.score
    || comparePlans(a.comp, b.comp)
    || (a.comp.sig || a.comp.name).localeCompare(b.comp.sig || b.comp.name, "en"));
}

// Model a pivot after equipping the preview. A partial match is useful for
// comparison, but can never contribute to a full-build flexibility count.
export function analyseLoadout({ source, comps, plan, built, craftId, itemMeta }) {
  const items = pivotItems({ source, plan, built, craftId });
  const routes = analysePivots({ source, comps, items, itemMeta });
  const full = routes.filter(route => route.matched === items.length).length;
  return { source, items, routes, full };
}

// Recheck the remaining items together: removing one can free a slot or
// enable a different assignment. Only loose components can be held back.
export function craftToDelay({ analysis, crafts, comps, itemMeta }) {
  const { items, source, full } = analysis;
  if (!crafts?.length || items.length < 2) return null;
  let best = null;
  for (const [index, craft] of crafts.entries()) {
    const remaining = items.filter((_, i) => i !== index);
    const routes = analysePivots({ items: remaining, source, comps, itemMeta });
    const count = routes.filter(r => r.matched === remaining.length).length;
    if (count > full && (!best || count > best.count)) best = { craft, count, gain: count - full };
  }
  return best;
}
