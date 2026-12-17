import { carryOf } from "./boardAdvice.js";
import { lineupUnits } from "./compRanking.js";
import { isRecipe, missingFrom } from "./inventory.js";
import { quickStartItems } from "./quickStartItems.js";
import { unitGuide } from "./unitGuide.js";

// The sample publishes the same holder counts as Quick Start. Build from
// those counts, not a portrait's illustrated loadout or global item stats.
export function rankedPlan(stats, sig, championMeta, itemMeta) {
  const comp = stats.comps?.[sig];
  if (!sig || !comp || !Object.hasOwn(stats.comps, sig)) return null;
  const board = lineupUnits(comp, championMeta, itemMeta);
  const carryId = carryOf(comp);
  const { itemRoster: roster } = unitGuide({
    units: board,
    carries: carryId ? [{ id: carryId }] : [],
    top_items: Object.entries(comp.item_uses || {}).map(([id, row]) => ({
      ...row, id, name: stats.item_names?.[id], icon: stats.item_icons?.[id],
    })),
  }, championMeta, itemMeta);
  const priorities = quickStartItems(roster, board.map(u => u.id), roster.find(u => u.carry), itemMeta);
  return { ...priorities, board, comp, sig, name: stats.comp_names?.[sig] || sig };
}

// Each item is an independent option. Never count one Tear twice for Blue Buff.
export function itemStatus(item, { have, built }) {
  if (built[item.id]) return "Built";
  if (!isRecipe(item.id, item.meta)) return "";
  const missing = missingFrom(have, item.meta.recipe);
  return missing.length === 0 ? "Ready" : missing.length === 1 ? "Needs " + missing[0].name : "";
}
