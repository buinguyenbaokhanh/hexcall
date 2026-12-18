import { buildUnlocks, emptyGame, lineup, pressured, unlockState } from "./boardAdvice.js";
import { adjustCounts, missingFrom } from "./inventory.js";

// These counts come from the whole selected slice. Never feed them to
// lineupHolder, itemReach, or a comp's placement/slot calculations.
export function sampleHolders(stats, itemId, game = emptyGame) {
  return (stats.item_holders?.[itemId] || [])
    .filter(h => h.champion && h.n > 0 && unlockState(h.champion, game) !== "missed")
    .map(h => ({
      ...h, owned: game.owned.includes(h.champion),
      rule: buildUnlocks({ lineup_ids: [h.champion] }, game)[0],
    }))
    .sort((a, b) => Number(b.owned) - Number(a.owned) || b.n - a.n
      || a.champion.localeCompare(b.champion, "en"));
}

// A possible transfer is useful when the sample has no measured pairing.
// Explicitly keep these separate from observed comps and preserve board fit.
export function scoutingOptions(comps, holders, itemId) {
  const seen = new Set();
  const options = [];
  for (const h of holders) {
    if (h.rule?.blocked || h.rule?.expired) continue;
    for (const comp of comps) {
      if (seen.has(comp.sig) || comp.item_uses?.[itemId]?.n || !lineup(comp).includes(h.champion)) continue;
      seen.add(comp.sig);
      options.push({ comp, champion: h.champion });
      if (options.length === 3) return options;
    }
  }
  return options;
}

// A timing suggestion is a conditional play, never a claim about when an
// item was crafted. Owning a champion overrides its unlock or contest risk.
export function craftTiming({ held, holder, target, game = emptyGame, nameOf, verified }) {
  const wait = reason => ({ label: "Hold Components", wait: true, reason });
  if (held) return { label: "Already Built", reason: holder
    ? "Use the holder list to choose where to equip it." : "No available holder in this sample. Check your champion unlocks." };
  if (!verified && target) return wait("No verified fit in " + target.name + ". Check other recipes before committing.");
  if (!holder) return wait("No eligible holder in this sample. Keep your options open for another recipe.");
  const name = nameOf(holder);
  if (game.owned.includes(holder)) {
    return { label: "Craft Now", reason: (pressured(game) ? "Protect HP. " : "") + "You have " + name + ". Equip it if there’s room." };
  }
  const rule = buildUnlocks({ lineup_ids: [holder] }, game)[0];
  if (rule) return { ...wait(name + " · " + rule.requirement), unlock: rule.id };
  if (game.contested.includes(holder)) return wait(name + " is contested. Secure a holder first.");
  if (!verified || game.owned.length) return wait("Craft once you can field " + name + (verified ? "." : " or another listed holder."));
  return { label: "Craft Now", reason: "Build if " + name + " can equip it this round. Otherwise hold." };
}

// Compare deficits before and after spending this exact pair, including
// duplicate ingredients. A spare copy that keeps a route open costs nothing.
export function craftAlternatives(row, rows, have, target) {
  if (row.missing.length) return [];
  const left = adjustCounts(have, row.recipe, -1);
  const result = [];
  for (const other of [...rows.ready, ...rows.close]) {
    if (other.id === row.id || (target && !other.supported)) continue;
    const after = missingFrom(left, other.recipe);
    if (after.length <= other.missing.length) continue;
    result.push({ row: other, after });
  }
  return result.sort((a, b) => Number(b.row.onCarry) - Number(a.row.onCarry)
    || a.row.missing.length - b.row.missing.length
    || Number(b.row.supported) - Number(a.row.supported)
    || (b.row.holder?.n || 0) - (a.row.holder?.n || 0)
    || (b.row.stat?.n || 0) - (a.row.stat?.n || 0)
    || a.row.id.localeCompare(b.row.id, "en"));
}
