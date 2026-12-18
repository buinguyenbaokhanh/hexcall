import { emptyGame, playable } from "./boardAdvice.js";

function amount(value) {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// Owned records identities, not stars or copies. A swap is a candidate to
// sell after replacing it. Never finance the plan with assumed sale proceeds.
export function pivotCosts(comp, game = emptyGame, championMeta = {}) {
  const ids = comp?.lineup_ids;
  const owned = [...new Set(game.owned || [])].filter(Boolean);
  // The popular-unit list can include several different lineups. Don't
  // turn it, or a lineup with a missed quest, into shopping instructions.
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string" || !id)
      || !playable(comp, { ...game, owned })) {
    return { keep: [], sell: [], buy: [], missingCosts: [], cost: null, shortfall: null, levelGap: null };
  }

  const target = [...new Set(ids)];
  const keep = owned.filter(id => target.includes(id));
  const sell = owned.filter(id => !target.includes(id));
  const buy = target.filter(id => !owned.includes(id));
  // One copy after any outstanding unlocks. No XP, shop refreshes, quest
  // expenses or upgrades. An incomplete catalogue cannot give a total.
  const missingCosts = buy.filter(id => {
    const price = championMeta?.[id]?.cost;
    return !Number.isSafeInteger(price) || price < 1;
  });
  const cost = missingCosts.length ? null : buy.reduce((sum, id) => sum + championMeta[id].cost, 0);
  const gold = amount(game.gold);
  const shortfall = cost === null || gold === null ? null : Math.max(0, cost - gold);
  // Use the observed lineup's level, not the most common finishing level
  // across all its variants or the champion count (Baron takes two slots).
  const level = amount(game.level);
  const targetLevel = amount(comp.lineup_level);
  const levelGap = level && targetLevel ? Math.max(0, targetLevel - level) : null;
  return { keep, sell, buy, missingCosts, cost, shortfall, levelGap };
}
