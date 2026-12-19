import { carryOf, holderScore, lineupHolders, slotsNeeded } from "./boardAdvice.js";
import { craftCombination } from "./inventory.js";
import { comparePlans, preferClosePlans } from "./planRanking.js";

// Bound the work per lineup when someone taps in a very large inventory.
// Search the strongest assignments first, using the same evidence as singles.
const MAX_VISITS = 2400;
const byId = (a, b) => a.localeCompare(b, "en");
const byValue = (a, b) => b.value - a.value || byId(a.id, b.id) || byId(a.holder.id, b.holder.id);
const byCoverage = (a, b) => b.equipped.length - a.equipped.length || b.crafts.length - a.crafts.length;
const byPlan = (a, b) => byCoverage(a, b) || b.score - a.score
  || comparePlans(a.comp, b.comp) || byId(a.key, b.key);

export function holderOptionsFor(comp, itemMeta, target = false) {
  const builds = new Map((comp.board || []).filter(u => !u.popularItems).map(u => [u.id, u.items || []]));
  return row => {
    const item = comp.item_uses?.[row.id];
    return lineupHolders(comp, row.id).map(holder => {
      const seen = builds.get(holder.id)?.filter(id => id === row.id).length || 0;
      return {
        id: row.id, recipe: row.recipe, row, holder, seen, slots: slotsNeeded(row.id, itemMeta[row.id] || row),
        value: holderScore(comp, item, holder) + Number(target && holder.id === carryOf(comp)),
      };
    }).sort(byValue);
  };
}

// Each edge represents one reported item/holder pairing. Search in a fixed
// order so swapped ingredients and permutations never get extra votes.
function plansFor(comp, ready, have, built, itemMeta, target) {
  const options = holderOptionsFor(comp, itemMeta, target);
  const choices = ready.flatMap(options).sort(byValue);
  if (!choices.length) return [];
  const owned = Object.keys(built).sort(byId).map(id => options({ ...itemMeta[id], id }))
    .filter(rows => rows.length).sort((a, b) => a.length - b.length || byValue(a[0], b[0]));
  const remaining = { ...have };
  const slots = new Map();
  const equipped = [], crafts = [];
  const maxCrafts = Math.floor(Object.values(have).reduce((n, count) => n + count, 0) / 2);
  const best = [];
  let visits = 0, mostEquipped = -1;

  function equip(row, list, next) {
    const unit = row.holder.id;
    const used = slots.get(unit) || 0;
    if (used + row.slots > 3) return;
    let copies = 0, linked = false;
    if (used) {
      for (const items of [equipped, crafts]) {
        for (const item of items) {
          if (item.holder.id !== unit) continue;
          if (item.id === row.id) copies++;
          if (row.seen && item.seen) linked = true;
        }
      }
    }
    // A reported single copy doesn't establish that two can stack.
    if (copies >= Math.max(1, row.seen)) return;
    // A pair in the comp's recorded build is stronger evidence than two
    // independent frequencies. Never use generated popular-item fallbacks.
    slots.set(unit, used + row.slots);
    list.push(row);
    next(row.value + (linked ? 1 : 0));
    list.pop();
    slots.set(unit, used);
  }

  function search(start, score) {
    if (++visits > MAX_VISITS) return;
    const floor = best[2];
    if (crafts.length >= 2 && (!floor || crafts.length > floor.crafts.length ||
        (crafts.length === floor.crafts.length && score >= floor.score))) {
      const ids = crafts.map(row => row.id).sort().join("|");
      const index = best.findIndex(p => p.ids === ids);
      if (index === -1 || score > best[index].score) {
        if (index !== -1) best.splice(index, 1);
        best.push({ comp, key: comp.sig + ":" + ids, ids, score,
          crafts: crafts.slice(), equipped: equipped.slice() });
        best.sort(byPlan);
        if (best.length > 3) best.pop();
      }
    }
    if (crafts.length >= maxCrafts) return;
    for (let i = start; i < choices.length && visits < MAX_VISITS; i++) {
      const row = choices[i];
      // Every future row has at most this value plus one recorded-build
      // bonus. Once even that cannot enter the top three, stop this branch.
      if (best[2]?.crafts.length === maxCrafts &&
          score + (maxCrafts - crafts.length) * (row.value + 1) < best[2].score) break;
      const [a, b] = row.recipe;
      if (!remaining[a.id] || !(remaining[b.id] >= (a.id === b.id ? 2 : 1))) continue;
      remaining[a.id]--;
      remaining[b.id]--;
      equip(row, crafts, value => search(row.seen > 1 ? i : i + 1, score + value));
      remaining[a.id]++;
      remaining[b.id]++;
    }
  }

  // Reserve slots for finished copies before spending any components. Try
  // alternate holders too, so a contested slot needn't strand another item.
  function reserve(index, start, copies, score) {
    if (++visits > MAX_VISITS) return;
    if (index === owned.length) {
      if (equipped.length < mostEquipped) return;
      if (equipped.length > mostEquipped) best.length = 0;
      mostEquipped = equipped.length;
      search(0, score);
      return;
    }
    const rows = owned[index];
    if (copies < built[rows[0].id]) {
      for (let i = start; i < rows.length && visits < MAX_VISITS; i++) {
        const row = rows[i];
        equip(row, equipped, value => reserve(index, row.seen > 1 ? i : i + 1, copies + 1, score + value));
      }
    }
    reserve(index + 1, 0, 0, score);
  }
  reserve(0, 0, 0, comp.match?.score ?? comp.fit ?? 0);
  const describe = ({ row, holder }) => ({ ...row, holder });
  return best.map(p => ({ ...p, crafts: p.crafts.map(describe), equipped: p.equipped.map(describe) }));
}

export function optimiseCombinations({ comps, ready, have, built = {}, itemMeta = {}, targetSig }) {
  const plans = comps.filter(comp => !targetSig || comp.sig === targetSig)
    .flatMap(comp => plansFor(comp, ready, have, built, itemMeta, !!targetSig)).sort(byPlan);
  const unique = [];
  for (const plan of preferClosePlans(plans, byCoverage, p => p.score, p => p.comp)) {
    if (unique.some(p => p.ids === plan.ids)) continue;
    const next = craftCombination(have, built, plan.crafts);
    if (!next) continue;
    const unused = { ...built };
    for (const row of plan.equipped) if (--unused[row.id] === 0) delete unused[row.id];
    unique.push({ ...plan, left: next.have, unused });
    if (unique.length === 3) break;
  }
  return unique;
}
