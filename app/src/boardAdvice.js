import { levelPlans } from "./levelPlans.js";
import { boardUnlocks, unlockFor } from "./unlocks.js";

// Context affects recommendation order only. Never adjust reported placement,
// top-four rates or the sample size with the player's inputs.
export const emptyGame = { stage: "", level: "", hp: "", gold: "", owned: [], contested: [], items: [] };
export const hasGame = (game) => Object.values(game).some(v => v.length > 0);
export const lineup = (c) => c.lineup_ids?.length ? c.lineup_ids : (c.board || []).map(u => u.id);
export const carryOf = (c) => c.profile?.carry || c.board?.find(u => u.carry)?.id;
const finish = (c) => c.profile?.finish_level || c.lineup_level;
export const pressured = (game) => game.hp !== "" && Number(game.hp) <= 35;
const late = (game) => Number(game.stage.split("-")[0]) >= 4;
export const shortOnGold = (game) => game.gold !== "" && Number(game.gold) < 20;

const SERAPHINE = "DA_Seraphine19_Indie";
const AKALIS = ["DA_AkaliKDA19", "DA_Akali_TrueDamage19"];
export function otherAkali(id) {
  return AKALIS.includes(id) ? AKALIS.find(form => form !== id) : null;
}

// Only ownership proves which form is available. A contested unit belongs
// to another player and must not remove a form from our candidate pool.
export function incompatibleAkali(comp, game) {
  const blocked = otherAkali(game.owned.find(id => AKALIS.includes(id)));
  return blocked && lineup(comp).includes(blocked) ? blocked : null;
}

// Limit requirements to the board being recommended. The item sample can
// include extra holders from other variants. An owned unit is already usable.
export function buildUnlocks(comp, game = emptyGame, holders = []) {
  const ids = lineup(comp).filter(id => !game.owned.includes(id));
  const blocked = incompatibleAkali(comp, game);
  const timed = game.stage && ids.includes(SERAPHINE);
  const priority = blocked || (timed && SERAPHINE)
    || [carryOf(comp), ...holders].find(id => ids.includes(id) && unlockFor(id));
  return boardUnlocks(ids, priority).map(rule => {
    if (rule.id === blocked) return {
      ...rule, blocked: true, requirement: "Unavailable because you own " + unlockFor(otherAkali(blocked)).name + ".",
      hint: "Only one Akali form can unlock per game. Choose a different comp.",
    };
    if (game.stage >= "2-4" && rule.id === SERAPHINE) return {
      ...rule, expired: true, requirement: "The 2-4 deadline has passed. If still locked, use a substitute.",
      hint: "Seraphine required 4 shop rerolls before the Stage 2 carousel. Keep her if you met that goal.",
    };
    return rule;
  });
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

export function rankForGame(comps, game, itemMeta = {}, focusId, targetSig) {
  if (!hasGame(game)) return comps;
  const inventory = game.items.length ? inventoryFor(game.items, itemMeta) : null;
  return comps.filter(comp => !incompatibleAkali(comp, game)).map(comp => {
    const core = lineup(comp);
    const carry = carryOf(comp);
    const keep = game.owned.filter(id => core.includes(id));
    const blocked = game.contested.filter(id => core.includes(id));
    const { gear, alternatives, unmatched } = inventory ? itemPlan(comp, inventory, itemMeta, focusId, targetSig)
      : { gear: [], alternatives: [], unmatched: [] };
    // Favour commonly played units, with a stronger signal for a named carry.
    const units = keep.reduce((sum, id) => sum + (id === carry ? 5 :
      1 + 2 * (comp.board?.find(u => u.id === id)?.play_rate || 0)), 0);
    const items = gear.reduce((sum, g) => sum + g.value, 0);
    const contested = blocked.reduce((sum, id) => sum + (id === carry ? 11 : 2), 0);
    // Late/low-resource boards have less room to wait for upgrades. Reaching
    // level ten is a special constraint even when the player hasn't set a level.
    const target = finish(comp);
    const room = pressured(game) ? 0 : late(game) || shortOnGold(game) ? 1 : 2;
    const gap = game.level && target ? Math.max(0, target - Number(game.level) - room) : 0;
    const stretch = gap * (pressured(game) ? 3 : 1) + (target === 10 && Number(game.level) < 10 ? 3 : 0);
    const factors = { augments: comp.fit || 0, units, items, contested: -contested, levels: -stretch };
    const score = Object.values(factors).reduce((sum, n) => sum + n, 0);
    const coversFocus = !!focusId && gear[0]?.id === focusId;
    const heldCount = gear.filter(g => g.held).length;
    return { ...comp, match: { keep, blocked, gear, alternatives, unmatched, score, factors, gap, coversFocus, heldCount } };
  }).sort((a, b) => Number(b.match.coversFocus) - Number(a.match.coversFocus)
    || b.match.gear.length - a.match.gear.length || b.match.heldCount - a.match.heldCount
    || b.match.score - a.match.score || a.avg_placement - b.avg_placement
    || (a.sig || a.name || "").localeCompare(b.sig || b.name || "", "en"));
}

// Keep unsupported boards available to ordinary browsing, but don't call a
// placement tie-break a personalised match. Only an explicit item selection
// requires the corresponding holder in every result.
export function matchesForPlan(ranked, game, focusId) {
  if (focusId) return ranked.filter(c => c.match?.gear.some(g => g.id === focusId));
  if (!game.items.length) return ranked;
  const withGear = ranked.filter(c => c.match?.gear.length);
  if (withGear.length) return withGear;
  return ranked.filter(c => c.match?.keep.length || c.fit > 0);
}

// Suggestions are deliberately conditional. End-of-game data can't tell us
// when a player rolled, their shop odds, or whether they were win-streaking.
export function nextMove(comp, game, championMeta) {
  const target = finish(comp);
  const level = Number(game.level);
  const roll = comp.profile?.reroll;
  const holders = (comp.match?.gear || []).map(item => item.holder.id);
  const rules = buildUnlocks(comp, game, holders);
  const urgent = rules.find(rule => rule.blocked || rule.expired);
  if (urgent) return (pressured(game) ? "Protect HP with your strongest upgrades. " : "")
    + urgent.name + " · " + urgent.requirement + " " + urgent.hint;
  const gate = rules.find(rule => (game.stage && rule.id === SERAPHINE)
    || rule.id === carryOf(comp) || holders.includes(rule.id));
  if (pressured(game)) {
    if (gate) return `Protect HP with your strongest upgrades. If ${gate.name} is still locked, keep a temporary holder and avoid rolling for ${gate.name}.`;
    return shortOnGold(game)
      ? "Protect HP with your strongest upgraded units. Spend your last gold on immediate upgrades before buying XP."
      : "Stabilise before buying XP. Roll for upgrades you can field immediately, then reassess after combat.";
  }
  if (gate) return `Check ${gate.name}’s unlock before spending gold. ${gate.requirement} ${gate.hint}`;
  if (shortOnGold(game)) return "Save toward your next interest threshold. Only buy upgrades that improve your active board.";
  if (level && target && level >= target) {
    return roll ? "Stay on this level while you finish your closest three-star upgrades."
      : "Prioritise upgrading your carry and frontline before buying more XP.";
  }
  // Generic level examples assume the player hasn't completed quests yet.
  const ownedGate = game.owned.some(id => (id === SERAPHINE || id === carryOf(comp)) && unlockFor(id) && lineup(comp).includes(id));
  if (level >= 4 && !ownedGate) {
    const plan = levelPlans({ comp, championMeta }).find(p => p.level === level);
    if (plan?.advice && !plan.ids.some(id => game.contested.includes(id))) return plan.advice;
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
