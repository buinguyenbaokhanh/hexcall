import { investment, underPressure } from "./boardState.js";
import { levelPlans } from "./levelPlans.js";
import { comparePlans, preferClosePlans } from "./planRanking.js";
import { reportedLevels } from "./compEvidence.js";
import { emergingFloor } from "./rankingStats.js";
import { boardUnlocks, SERAPHINE, SONA, unlockFor } from "./unlocks.js";

// Context affects eligibility and order. Never adjust reported placement,
// top-four rates or the sample size with the player's inputs.
export const emptyGame = {
  stage: "", level: "", hp: "", gold: "", owned: [], contested: [], items: [],
  stars: {}, copies: {}, xpLeft: "", removers: "", form: "",
  unlocked: [], missed: [], rerolls: "", inspirations: "",
};
export const questCounters = {
  [SERAPHINE]: { field: "rerolls", label: "Rerolls Before 2-4", goal: 4 },
  [SONA]: { field: "inspirations", label: "Collab Inspirations", goal: 20 },
};
const hyperpopQuests = new Set(["DA_Lulu19", "DA_Tristana19", "DA_Teemo19"]);
export const hasGame = (game) => Object.values(game).some(v => v.length > 0);
export const carryOf = (c) => c.profile?.carry || c.board?.find(u => u.carry)?.id;
export function lineup(comp) {
  if (comp.lineup_ids?.length) return comp.lineup_ids;
  if (comp.board?.length) return comp.board.map(u => u.id);
  const carry = carryOf(comp);
  return carry ? [carry] : [];
}
const finish = (c) => c.profile?.finish_level || c.lineup_level;
export const pressured = underPressure;
const late = (game) => Number(game.stage.split("-")[0]) >= 4;
export const shortOnGold = (game) => game.gold !== "" && Number(game.gold) < 20;

const AKALIS = ["DA_AkaliKDA19", "DA_Akali_TrueDamage19"];
export function otherAkali(id) {
  return AKALIS.includes(id) ? AKALIS.find(form => form !== id) : null;
}

// The selected stage is the only clock. A final board or an augment slot
// cannot tell us how many rerolls a player made, or whether a quest is done.
export function pastDeadline(id, game) {
  if (id !== SERAPHINE || !game.stage) return false;
  const [stage, round] = game.stage.split("-").map(Number);
  return stage > 2 || (stage === 2 && round >= 4);
}

function confirmed(id, game) {
  if (game.owned.includes(id) || game.unlocked?.includes(id)) return true;
  const counter = questCounters[id];
  return !!counter && Number(game[counter.field]) === counter.goal
    && Number(game.level || 0) >= unlockFor(id).level;
}

export function unlockState(id, game = emptyGame) {
  if (!unlockFor(id) || game.owned.includes(id)) return "unlocked";
  const other = otherAkali(id);
  if (other && confirmed(other, game)) return "missed";
  if (game.missed?.includes(id)) return "missed";
  if (confirmed(id, game)) return "unlocked";
  return pastDeadline(id, game) ? "missed" : "achievable";
}

// Check only the actual example roster. Variants can contain different units.
export function playable(comp, game) {
  return !lineup(comp).some(id => unlockState(id, game) === "missed");
}

export function unlockInfo(id, game = emptyGame) {
  const rule = unlockFor(id);
  if (!rule) return null;
  const state = unlockState(id, game);
  const result = { ...rule, state };
  if (state === "unlocked") return result;
  if (state === "achievable") {
    if (id === SERAPHINE && Number(game.rerolls) > 0) {
      const left = questCounters[id].goal - Number(game.rerolls);
      result.requirement = left + " more reroll" + (left === 1 ? "" : "s") + " before the 2-4 carousel.";
    }
    if (id === SONA && Number(game.inspirations) > 0) {
      const left = questCounters[id].goal - Number(game.inspirations);
      const level = Number(game.level || 0) < rule.level ? "Reach level " + rule.level + "." : "";
      result.requirement = left
        ? [left + " more Collab Inspiration" + (left === 1 ? "" : "s") + " in player combat.", level].filter(Boolean).join(" ")
        : "Collab complete. " + level;
      result.hint = (left ? "Field 3 different Collab champions until 20/20." : "You can replace your Collab champions now.")
        + " Reserve 7 gold for Sona.";
    }
    // Quest examples can mention an optional enabler the player ruled out.
    if (hyperpopQuests.has(id) && unlockState("DA_Kobuko19", game) === "missed")
      result.hint = "Check that your available champions can activate Hyperpop before committing.";
    if (id === "DA_Aphelios19" && unlockState("DA_Alune19", game) === "missed") {
      result.requirement = "Field a 2★ Yone.";
      result.hint = "Keep three Yone copies to complete this route.";
    }
    return result;
  }
  const other = otherAkali(id);
  if (other && confirmed(other, game)) return {
    ...result, blocked: true, reason: "conflict",
    requirement: "Unavailable because you " + (game.owned.includes(other) ? "own " : "unlocked ") + unlockFor(other).name + ".",
    hint: "Only one Akali form can unlock per game. Choose a different comp.",
  };
  if (pastDeadline(id, game)) return {
    ...result, expired: true, reason: "deadline",
    requirement: "The 2-4 deadline has passed. If still locked, use a substitute.",
    hint: "Four shop rerolls were required before the Stage 2 carousel. If you completed them, mark Seraphine as unlocked in Your Board.",
  };
  return {
    ...result, blocked: true, reason: "manual", requirement: "Marked as missed in Your Board.",
    hint: "Choose another lineup or update this champion’s status in Your Board.",
  };
}

// Hide completed quests, surface hard stops before tips, then prioritise
// deadlines, the carry, and the proposed item holders.
export function buildUnlocks(comp, game = emptyGame, holders = []) {
  const ids = lineup(comp).filter(id => unlockState(id, game) !== "unlocked");
  const priority = ids.find(id => unlockState(id, game) === "missed")
    || (game.stage && ids.includes(SERAPHINE) && SERAPHINE)
    || [carryOf(comp), ...holders].find(id => ids.includes(id));
  return boardUnlocks(ids, priority).map(rule => unlockInfo(rule.id, game))
    .sort((a, b) => Number(b.state === "missed") - Number(a.state === "missed"));
}

function inventoryFor(items, itemMeta) {
  const counts = new Map();
  for (const id of items) counts.set(id, (counts.get(id) || 0) + 1);
  // A loose component can appear in end-of-game data. It is an ingredient,
  // not evidence for recommending that board on its own.
  const components = new Set();
  for (const [id, item] of Object.entries(itemMeta)) {
    if (item?.recipe?.length !== 2 || !item.recipe.every(p => p?.id && p.id !== id)) continue;
    for (const part of item.recipe) components.add(part.id);
  }
  return { counts, components };
}

function canCraft(parts, counts) {
  if (parts?.length !== 2) return false;
  const [a, b] = parts;
  return counts.has(a.id) && counts.get(b.id) >= (a.id === b.id ? 2 : 1);
}

export function lineupHolders(comp, itemId) {
  const item = comp.item_uses?.[itemId];
  if (!(item?.n > 0)) return [];
  const core = lineup(comp);
  return (item.holders || []).filter(h => h.id && h.n > 0 && core.includes(h.id));
}

// Use the same evidence in recipe comparisons and in the suggested lineup.
// A named carry takes precedence only when it actually held that item.
export function lineupHolder(comp, itemId, preferCarry = false) {
  const holders = lineupHolders(comp, itemId);
  if (preferCarry) {
    const carry = carryOf(comp);
    const preferred = holders.find(h => h.id === carry);
    if (preferred) return preferred;
  }
  return holders.sort((a, b) => b.n - a.n || a.id.localeCompare(b.id, "en"))[0];
}

export function slotsNeeded(id, meta) {
  // Current and radiant Thief's Gloves can have empty descriptions.
  return /thiefs?gloves/i.test(id) || /thief['’]?s gloves/i.test(meta?.name)
    || /consumes 3 item slots/i.test(meta?.description) ? 3 : 1;
}

export function holderScore(comp, item, holder) {
  // Rank by how often the holder uses this item per board AND how much of
  // the item's usage belongs to that holder. Discount small counts so a
  // lone copy with 100% share doesn't outrank well-supported pairings.
  // These smoothing weights only affect sorting, never the displayed data.
  const perBoard = Math.min(1, holder.n / ((comp.n || item.n) + 100));
  const share = holder.n / (item.n + 20);
  const carryBonus = holder.id === carryOf(comp) ? holder.n / (holder.n + 20) : 0;
  // Use placement to distinguish similarly supported holders. Shrink
  // towards lobby average (4.5) and cap its influence for rare pairings.
  const placement = Number.isFinite(holder.avg)
    ? Math.max(-1.5, Math.min(1.5, 4.5 - holder.avg)) * holder.n / (holder.n + 100) : 0;
  return 3 * perBoard + 2 * share + carryBonus + 0.4 * placement;
}

function itemPlan(comp, inventory, itemMeta, focusId, targetSig) {
  const { counts, components } = inventory;
  const available = [];
  for (const [id, item] of Object.entries(comp.item_uses || {})) {
    if (components.has(id) || !(item?.n > 0)) continue;
    const held = counts.has(id);
    // An explicit null means the planner is previewing an unavailable recipe.
    // Only suggest a different craft when the caller left the choice open.
    if (!held && ((focusId !== undefined && id !== focusId) || !canCraft(itemMeta[id]?.recipe, counts))) continue;
    const holder = lineupHolder(comp, id, id === focusId && !!targetSig && comp.sig === targetSig);
    if (!holder) continue;
    // Confirming a selected craft changes the inventory, not its fit.
    const value = holderScore(comp, item, holder) * (held || id === focusId ? 1 : 0.65);
    available.push({ id, holder, held, copies: counts.get(id) || 1, value, n: item.n });
  }
  // One row per item type, even with duplicate copies. A single proposed
  // craft keeps the same component from being spent on two alternatives.
  const found = available.sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId)
    || b.value - a.value || b.holder.n - a.holder.n || a.id.localeCompare(b.id, "en"));
  const craft = found.find(item => !item.held);
  // Per-item frequencies do not describe a single joint loadout. Reserve
  // slots for the focused item, then the strongest compatible pairings.
  // Copies are an inventory count, not a claim that all copies went here.
  const occupied = new Map();
  const gear = [], alternatives = [];
  for (const entry of found) {
    if (!entry.held && entry !== craft) continue;
    const holder = entry.holder.id;
    const slots = (occupied.get(holder) || 0) + slotsNeeded(entry.id, itemMeta[entry.id]);
    if (slots > 3) alternatives.push(entry);
    else {
      occupied.set(holder, slots);
      gear.push(entry);
    }
  }
  const unmatched = [...counts.keys()].filter(id => !components.has(id)
    && !available.some(entry => entry.id === id)).sort();
  return { gear, alternatives, unmatched };
}

// An extra level in the plan doesn't complete a quest. Check the actual
// example, including support units such as Smeech on a Jazz finish.
function pendingLateUnlock(comp, game) {
  return lineup(comp).map(unlockFor).find(rule =>
    rule?.level >= 9 && unlockState(rule.id, game) === "achievable") || null;
}

const byCoverage = (a, b) => Number(b.match.coversFocus) - Number(a.match.coversFocus)
  || b.match.gear.length - a.match.gear.length || b.match.heldCount - a.match.heldCount
  || Number(b.match.reachable) - Number(a.match.reachable);

export function rankForGame(comps, game, itemMeta = {}, focusId, targetSig, transitions) {
  if (!hasGame(game)) return comps;
  const inventory = game.items.length ? inventoryFor(game.items, itemMeta) : null;
  const ranked = comps.filter(comp => playable(comp, game)).map(comp => {
    const core = lineup(comp);
    const carry = carryOf(comp);
    const keep = game.owned.filter(id => core.includes(id));
    const blocked = game.contested.filter(id => core.includes(id));
    const { gear, alternatives, unmatched } = inventory ? itemPlan(comp, inventory, itemMeta, focusId, targetSig)
      : { gear: [], alternatives: [], unmatched: [] };
    // Count a retained unit once regardless of how often the historical
    // sample lists it. Sparse unit summaries must not break identical cores.
    const row = transitions?.get(comp.sig);
    const units = keep.reduce((sum, id) => sum + (id === carry ? 5 : 1)
      + investment(game, id), 0);
    const items = gear.reduce((sum, g) => sum + g.value, 0);
    const contested = blocked.reduce((sum, id) => sum + (id === carry ? 11 : 2), 0);
    // Late/low-resource boards have less room to wait for upgrades. Reaching
    // level ten is a special constraint even when the player hasn't set a level.
    const target = comp.lineup_level || finish(comp);
    const room = pressured(game) ? 0 : late(game) || shortOnGold(game) ? 1 : 2;
    const gap = game.level && target ? Math.max(0, target - Number(game.level) - room) : 0;
    const stretch = gap * (pressured(game) ? 3 : 1) + (target === 10 && Number(game.level) < 10 ? 3 : 0);
    const pending = pendingLateUnlock(comp, game);
    // Reserve one full support-unit weight until the unlock is confirmed.
    // Don't charge twice if the existing level cost already covers it.
    const levelCost = Math.max(stretch, pending ? 3 : 0);
    // Score the transition separately from the build's item evidence.
    // An available single-unit upgrade into an empty slot is a real gain.
    const open = game.level && game.owned.length && Number(game.level) > game.owned.length;
    const extend = open && keep.length === game.owned.length && core.length === keep.length + 1
      && target <= Number(game.level) && !buildUnlocks(comp, game).length;
    const ready = extend && (!row || (row.cost != null && row.missingGold === 0 && !row.carryContested));
    const reachable = !!(row && game.level && game.owned.length >= 4 && row.retained >= .6
      && row.levelGap === 0 && row.missingGold === 0 && row.rules.length === 0
      && !row.carryContested && row.sell.length <= (pressured(game) ? 1 : 3)
      && !row.moves.some(m => m.kind === "blocked"));
    const deficit = row?.missingGold || 0;
    const gearRisk = row?.moves.filter(m => m.kind === "blocked").length || 0;
    const remaining = row?.rules.filter(r => r.id !== pending?.id).length || 0;
    const travel = row && game.owned.length && (late(game) || pressured(game) || Number(game.level) >= 7)
      ? (row.buy.length * (pressured(game) ? 1 : .35) + remaining * 1.5
        + (deficit ? 3 + Math.min(8, deficit) : 0) + gearRisk * 1.5) : 0;
    const equipped = row?.moves.filter(m => m.from && m.from.id === carry && m.from.id === m.to?.id).length || 0;
    const factors = { augments: comp.fit || 0, units, items, contested: -contested, levels: -levelCost,
      transition: (ready ? 3 : 0) + equipped - travel };
    const score = Object.values(factors).reduce((sum, n) => sum + n, 0);
    const coversFocus = !!focusId && gear[0]?.id === focusId;
    const heldCount = gear.filter(g => g.held).length;
    return { ...comp, match: { keep, blocked, gear, alternatives, unmatched, score, factors, gap, pending, row, reachable, coversFocus, heldCount } };
  }).sort((a, b) => byCoverage(a, b)
    || b.match.score - a.match.score || comparePlans(a, b)
    || (a.sig || a.name || "").localeCompare(b.sig || b.name || "", "en"));
  return preferClosePlans(ranked, byCoverage, row => row.match.score, row => row);
}

// Keep unsupported boards available to ordinary browsing, but don't call a
// ranking tie-break a personalised match. Only an explicit item selection
// requires the corresponding holder in every result.
export function matchesForPlan(ranked, game, focusId) {
  if (focusId) return ranked.filter(c => c.match?.gear.some(g => g.id === focusId));
  if (!game.items.length) return ranked;
  const withGear = ranked.filter(c => c.match?.gear.length);
  if (withGear.length) return withGear;
  return ranked.filter(c => c.match?.keep.length || c.fit > 0);
}

// Final levels are not a timeline. Only describe boards ending here, and
// never infer a missing row from the totals of the other levels.
export function finishContext(comp, game, stats) {
  if (!game.level) return "";
  const row = reportedLevels(comp).find(r => r.level === Number(game.level));
  if (!row || !(row.n >= emergingFloor(stats)) || !Number.isFinite(row.avg)) return "";
  return "Average placement was " + row.avg.toFixed(2) + " across " + row.n.toLocaleString("en-US")
    + " " + comp.name + " boards that finished at level " + row.level + ".";
}

// Suggestions are deliberately conditional. End-of-game data can't tell us
// when a player rolled, their shop odds, or whether they were win-streaking.
export function nextMove(comp, game, championMeta) {
  const target = comp.lineup_level || finish(comp);
  const level = Number(game.level);
  const roll = comp.profile?.reroll;
  const holders = (comp.match?.gear || []).map(item => item.holder.id);
  const rules = buildUnlocks(comp, game, holders);
  const urgent = rules.find(rule => rule.blocked || rule.expired);
  if (urgent) return (pressured(game) ? "Protect HP with your strongest upgrades. " : "")
    + urgent.name + " · " + urgent.requirement + " " + urgent.hint;
  const gate = rules.find(rule => (game.stage && rule.id === SERAPHINE)
    || rule.id === carryOf(comp) || holders.includes(rule.id)) || pendingLateUnlock(comp, game);
  if (pressured(game)) {
    if (gate) return `Protect HP with your strongest upgrades. If ${gate.name} is still locked, keep a temporary holder and avoid rolling for ${gate.name}.`;
    return shortOnGold(game)
      ? "Protect HP with your strongest upgraded units. Spend your last gold on immediate upgrades before buying XP."
      : "Stabilise before buying XP. Roll for upgrades you can field immediately, then reassess after combat.";
  }
  if (comp.match?.row?.missingGold) return `Keep your current board. You need at least ${comp.match.row.missingGold}g more for this switch.`;
  if (game.contested.includes(carryOf(comp))) return "Scout other boards before rolling for the contested carry. Finish uncontested upgrades first.";
  if (gate) return `Check ${gate.name}’s unlock before spending gold. ${gate.requirement} ${gate.hint}`;
  if (shortOnGold(game)) return "Save toward your next interest threshold. Only buy upgrades that improve your active board.";
  if (level && target && level >= target) {
    return roll ? "Stay on this level while you finish your closest three-star upgrades."
      : "Prioritise upgrading your carry and frontline before buying more XP.";
  }
  // An example board may use a temporary holder the player never bought.
  // Only borrow generic levelling advice before the user enters their units.
  const completedGate = lineup(comp).some(id => unlockFor(id) && confirmed(id, game));
  if (level >= 4 && !completedGate && !game.owned.length) {
    const plan = levelPlans({ comp, championMeta }).find(p => p.level === level);
    if (plan?.advice && !plan.ids.some(id => game.contested.includes(id) || unlockState(id, game) === "missed")) return plan.advice;
  }
  if (late(game)) {
    return roll ? "Scout your reroll targets. Finish uncontested pairs first and save XP for your next useful addition."
      : "Upgrade your frontline before pushing levels. Buy XP if the extra slot activates a trait or adds a key unit.";
  }
  if (game.stage || level || game.owned.length) {
    return "Keep your upgraded units in play and build economy before committing to the final carry.";
  }
  return "Check your shop for upgrades that fit this lineup. Keep enough gold for your next interest threshold.";
}
