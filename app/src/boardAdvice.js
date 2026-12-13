import { levelPlans } from "./levelPlans.js";

// Context affects recommendation order only. Never adjust reported placement,
// top-four rates or the sample size with the player's inputs.
export const emptyGame = { stage: "", level: "", hp: "", gold: "", owned: [], contested: [], items: [] };
export const hasGame = (game) => Object.values(game).some(v => v.length > 0);
export const lineup = (c) => c.lineup_ids?.length ? c.lineup_ids : (c.board || []).map(u => u.id);
export const carryOf = (c) => c.profile?.carry || c.board?.find(u => u.carry)?.id;
const finish = (c) => c.profile?.finish_level || c.lineup_level;
const pressured = (game) => game.hp !== "" && Number(game.hp) <= 35;
const late = (game) => Number(game.stage.split("-")[0]) >= 4;
const shortOnGold = (game) => game.gold !== "" && Number(game.gold) < 20;

// A component pair is a possible craft. Show just one suggestion so a single
// Tear never counts toward two items in a recommendation.
function itemPlan(comp, game, itemMeta, core) {
  const selected = new Set(game.items);
  const carry = carryOf(comp);
  const available = [];
  for (const [id, item] of Object.entries(comp.item_uses || {})) {
    const held = selected.has(id);
    const parts = itemMeta[id]?.recipe;
    if (!held && !(parts?.length === 2 && selected.has(parts[0].id) && selected.has(parts[1].id)
      && (parts[0].id !== parts[1].id || game.items.filter(k => k === parts[0].id).length >= 2))) continue;
    const holder = item.holders.filter(h => core.includes(h.id))
      .sort((a, b) => b.n - a.n)[0];
    if (!holder) continue;
    const value = (2 + 2 * holder.share + (holder.id === carry ? 2 : 0)) * (held ? 1 : 0.65);
    available.push({ id, holder, held, value, n: item.n });
  }
  const found = available.sort((a, b) => b.value - a.value);
  const craft = found.find(item => !item.held);
  return found.filter(item => item.held || item === craft);
}

export function rankForGame(comps, game, itemMeta) {
  if (!hasGame(game)) return comps;
  return comps.map(comp => {
    const core = lineup(comp);
    const carry = carryOf(comp);
    const keep = game.owned.filter(id => core.includes(id));
    const blocked = game.contested.filter(id => core.includes(id));
    const gear = game.items.length ? itemPlan(comp, game, itemMeta, core) : [];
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
    const score = (comp.fit || 0) + units + items - contested - stretch;
    return { ...comp, match: { keep, blocked, gear, score, gap } };
  }).sort((a, b) => b.match.score - a.match.score || a.avg_placement - b.avg_placement);
}

// Suggestions are deliberately conditional. End-of-game data can't tell us
// when a player rolled, their shop odds, or whether they were win-streaking.
export function nextMove(comp, game, championMeta) {
  const target = finish(comp);
  const level = Number(game.level);
  const roll = comp.profile?.reroll;
  if (pressured(game)) {
    return shortOnGold(game)
      ? "Protect HP with your strongest upgraded units. Finish an item before spending your last gold on XP."
      : "Stabilise before buying XP. Roll for upgrades you can field immediately, then reassess after combat.";
  }
  if (shortOnGold(game)) return "Save toward your next interest threshold. Only buy upgrades that improve your active board.";
  if (level && target && level >= target) {
    return roll ? "Stay on this level while you finish your closest three-star upgrades."
      : "Prioritise upgrading your carry and frontline before buying more XP.";
  }
  if (level >= 4) {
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
