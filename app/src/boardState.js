// Optional details are evidence about the active board, never a guess at
// copies in the shop. An unknown star level earns no preservation premium.
export function investment(game, id) {
  const stars = game.stars?.[id] || 1;
  const copies = game.copies?.[id] || 0;
  return (stars - 1) * 2 + (copies === 2 || copies === 8 ? 1 : 0);
}

export const underPressure = game => game.form === "losing" || (game.hp !== "" && Number(game.hp) <= 35);

// The player enters the actual cost shown in their game. This remains a
// lower bound when a second level, rolls, upgrades or quests are needed.
export function transitionBudget(game, gap, cost) {
  const xpGold = gap > 0 && game.xpLeft !== "" && game.xpLeft != null ? Number(game.xpLeft) : 0;
  const minimum = cost == null ? null : cost + xpGold;
  const missingGold = minimum == null || game.gold === "" ? null : Math.max(0, minimum - Number(game.gold));
  return { xpGold, minimum, missingGold };
}
