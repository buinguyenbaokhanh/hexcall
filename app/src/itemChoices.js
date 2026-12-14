import { carryOf, lineupHolder } from "./boardAdvice.js";
import { missingFrom } from "./inventory.js";

const volume = (a, b) => (b.stat?.n || 0) - (a.stat?.n || 0);
const byPlacement = (a, b) => (a.stat?.avg_placement ?? 99) - (b.stat?.avg_placement ?? 99);
const byId = (a, b) => a.id.localeCompare(b.id, "en");

// A carry comparison is about that carry first. When the item was only
// reported on teammates, rank by the copies on the actual suggested holder.
// Across all comps, keep placement as the deciding metric among supported items.
export function recipeGroups({ recipes, have, built, stats, comps, target }) {
  const all = recipes.map(recipe => {
    const { id } = recipe;
    const holder = target && lineupHolder(target.comp, id, true);
    const supported = target ? !!holder : comps.some(comp => lineupHolder(comp, id));
    return {
      ...recipe, missing: missingFrom(have, recipe.recipe), stat: stats.items?.[id],
      holder, use: target?.comp.item_uses?.[id], supported,
      onCarry: !!holder && holder.id === carryOf(target.comp),
    };
  });
  const support = (a, b) => Number(b.onCarry) - Number(a.onCarry)
    || Number(b.supported) - Number(a.supported)
    || (b.holder?.n || 0) - (a.holder?.n || 0);
  const byFit = (a, b) => support(a, b) || byPlacement(a, b) || volume(a, b) || byId(a, b);
  const ready = all.filter(r => !r.missing.length).sort(byFit);
  const close = all.filter(r => r.missing.length === 1).sort(byFit);
  all.sort((a, b) => Number(!!built[b.id]) - Number(!!built[a.id])
    || (target || (built[a.id] && built[b.id]) ? support(a, b) : 0)
    || volume(a, b) || byPlacement(a, b) || byId(a, b));
  return { all, ready, close };
}
