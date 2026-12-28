import { investment, transitionBudget } from "./boardState.js";
import { buildUnlocks, carryOf, emptyGame, pressured, rankForGame, shortOnGold } from "./boardAdvice.js";
import { pivotCosts } from "./pivotCosts.js";
import { pivotGear } from "./pivotGear.js";
import { comparePlans } from "./planRanking.js";

// This is a comparison of transition effort, never a predicted placement.
// Only finished items count toward transition coverage.
function compareLineup(comp, game, championMeta, itemMeta, holders) {
  const rules = buildUnlocks(comp, game);
  const missed = rules.filter(rule => rule.state === "missed");
  if (missed.length || !comp.lineup_ids?.length) return { comp, missed, fit: "Unavailable" };

  const units = pivotCosts(comp, game, championMeta);
  const gear = pivotGear(comp, game, itemMeta, holders);
  const { keep, sell, buy, levelGap, cost } = units;
  const funds = transitionBudget(game, levelGap, cost);
  const shortfall = funds.missingGold;
  const carry = carryOf(comp);
  const contested = comp.lineup_ids.filter(id => game.contested.includes(id));
  const carryContested = contested.includes(carry);
  const knownUnits = keep.length + sell.length;
  const knownItems = gear.moves.length;
  const retained = keep.length / Math.max(1, knownUnits);
  const filled = keep.length / (keep.length + buy.length);
  const matched = gear.transfers.length / Math.max(knownItems, 1);
  const evidence = keep.length + gear.transfers.length;
  // A single cheap shared unit shouldn't imply high compatibility. Give
  // credit for both the share retained and how much of the target is built.
  const team = 40 * retained + 42 * filled + (keep.includes(carry) ? 18 : 0);
  const base = knownItems ? (knownUnits ? 0.65 * team + 35 * matched : 58 * matched) : team;
  const urgent = pressured(game);
  const late = Number(game.stage.split("-")[0]) >= 4;
  const tight = shortOnGold(game);
  const levels = (levelGap || 0) * (urgent ? 15 : late || tight ? 8 : 4);
  const budget = cost === null ? 0 : cost * (urgent || tight ? .55 : .22)
    + (shortfall ? 12 + Math.min(shortfall, 18) : 0);
  const scarcity = (carryContested ? 18 : 0) + 3 * contested.length;
  const unlocks = 5 * rules.length + (rules.some(rule => rule.id === carry) ? 7 : 0);
  const invested = sell.reduce((total, id) => total + investment(game, id), 0);
  const retainedGear = gear.moves.filter(m => m.from && m.from.id === carry && m.to?.id === carry).length;
  const score = base + retainedGear * 3 - invested * 2 + Math.min(6, comp.fit || 0) - levels - budget - scarcity - unlocks;
  const high = score >= 62 && (filled >= .5 || keep.includes(carry)) && cost !== null
    && !shortfall && !carryContested && !rules.length && !(levelGap > 1);
  const fit = !knownUnits && !knownItems ? "Preview" : high ? "High" :
    evidence && score >= 28 ? "Medium" : "Low";
  return { comp, ...units, ...gear, ...funds, score, fit, rules, contested, carryContested, retained, evidence };
}

function recommendation(row, current, game) {
  if (row.fit === "Preview") return "Check Requirements";
  if (!row.evidence) return "Full Rebuild";
  if (row.carryContested) return "Contested Carry";
  if (row.rules.length) return "Needs Unlock";
  if (row.missingGold > 0) return "Over Budget";
  if (pressured(game) && (row.levelGap || row.sell.length > 1)) return "Stabilise First";
  if (row.fit === "Low") return "Major Pivot";
  if (row.levelGap > 1) return "Long-Term Pivot";
  if (current && row.retained >= .5 && row.fit === "High") return "Continue";
  return game.owned.length ? "Flexible Pivot" : "Item Match";
}

// Several carries can describe the very same roster. Break an effort tie
// using the Planner's item evidence before falling back to global Plan Rank.
// An expensive final build can inform the recipient on a cheaper board,
// but can never replace that board or assume an extra remover.
function preferItemCarry(available, game, itemMeta) {
  const first = available[0];
  if (!first?.evidence || !game.items.length || !game.owned.length) return;
  const ids = first.comp.lineup_ids;
  const peers = available.filter(r => r.score === first.score && r.cost === first.cost
    && r.comp.lineup_level === first.comp.lineup_level && r.comp.lineup_ids.length === ids.length
    && ids.every(id => r.comp.lineup_ids.includes(id))
    && r.transfers.length >= first.transfers.length && r.removeFrom.length <= first.removeFrom.length
    && !r.carryContested && !r.moves.some(m => m.kind === "blocked"));
  if (peers.length < 2) return;

  const transitions = new Map(available.map(r => [r.comp.sig, r]));
  const ranked = rankForGame(available.map(r => r.comp), game, itemMeta, undefined, undefined, transitions);
  const best = ranked[0];
  if (!best?.match?.gear.length) return;
  const carry = carryOf(best);
  const items = best.match.gear.filter(g => g.holder.id === carry);
  if (!items.length) return;
  const preferred = ranked.find(c => {
    const row = c.match.row;
    if (carryOf(c) !== carry || !peers.includes(row)) return false;
    return items.every(g => g.held
      ? row.moves.some(m => m.id === g.id && m.to?.id === carry)
      : c.match.gear.some(item => item.id === g.id && item.holder.id === carry));
  })?.match.row;
  if (preferred && preferred !== first) {
    available.splice(available.indexOf(preferred), 1);
    available.unshift(preferred);
  }
}

export function pivotOptions({ comps, game = emptyGame, championMeta = {}, itemMeta = {}, holders = {}, currentSig }) {
  const available = [], unavailable = [];
  for (const comp of comps) {
    const row = compareLineup(comp, game, championMeta, itemMeta, holders);
    (row.fit === "Unavailable" ? unavailable : available).push(row);
  }
  available.sort((a,b) => Number(!!b.evidence) - Number(!!a.evidence)
    || b.score - a.score || (a.cost ?? Infinity) - (b.cost ?? Infinity)
    || comparePlans(a.comp, b.comp) || a.comp.sig.localeCompare(b.comp.sig));
  if (!currentSig) preferItemCarry(available, game, itemMeta);
  // Without a stated target infer continuity only from an established core.
  for (const row of available) {
    row.current = row.comp.sig === currentSig;
    row.action = recommendation(row, currentSig ? row.current : row === available[0], game);
  }
  unavailable.sort((a,b) => Number(b.comp.sig === currentSig) - Number(a.comp.sig === currentSig)
    || Number(b.missed.some(r => r.id === carryOf(b.comp))) - Number(a.missed.some(r => r.id === carryOf(a.comp)))
    || a.comp.name.localeCompare(b.comp.name));
  return { available, unavailable };
}

export function transitionTip(row, game, name) {
  const { comp, cost, shortfall, levelGap, rules, contested, buy, sell, moves } = row;
  if (row.fit === "Preview") return "Add your champions or finished items to compare how much of your board you can keep.";
  if (row.carryContested) return "Scout " + name(carryOf(comp)) + " copies before rolling. Compare a different carry if other players are holding them.";
  if (!buy.length && !sell.length) return "You already own this lineup. Check your item holders before rolling for upgrades.";
  if (pressured(game) && (levelGap || sell.length > 1 || shortfall))
    return "Stabilise at your current level. Keep your upgraded units in play until replacements are ready.";
  if (rules.length) return "Complete " + rules[0].name + "’s unlock before spending gold on this switch.";
  if (row.xpGold && row.missingGold) return "Save at least " + row.missingGold + "g more for the units and your next level. Keep your board intact.";
  if (shortfall) return "Save " + shortfall + " more gold for the missing champions alone. Keep your current board intact.";
  if (levelGap > 1) return "Build toward level " + comp.lineup_level + " in stages. Hold your strongest frontline while you level.";
  if (cost === null) return "Some unit prices are missing. Check the shop before selling anyone.";
  if (row.fit === "Low") return "This switch has little overlap with your board. Look for a closer fit before committing.";
  if (shortOnGold(game) && buy.length) return "Keep gold for immediate upgrades. Don't roll for the whole lineup at once.";
  const priority = [carryOf(comp), ...moves.map(m => m.to?.id), ...buy]
    .find(id => buy.includes(id) && !contested.includes(id));
  return priority ? "Look for " + name(priority) + " first" + (sell.length ? ". Buy the replacement before selling an active unit." : " when the shop offers a copy.")
    : buy.length ? "Your remaining targets are contested. Check other boards before rolling."
    : "You have every target champion. Keep useful bench pairs until you need space.";
}
