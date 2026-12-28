import { carryOf, pressured, slotsNeeded } from "./boardAdvice.js";
import { investment } from "./boardState.js";
import { BARON } from "./unlocks.js";

const list = new Intl.ListFormat("en");
const includesAll = (row, ids) => ids.every(id => row.comp.lineup_ids.includes(id));
const blocked = row => row.moves.find(m => m.kind === "blocked");

// Several sampled carries can share all of the active units. A selected
// one-unit extension breaks that tie unless it would displace held gear.
function currentBoard(available, target) {
  const exact = available.filter(r => !r.sell.length && !r.buy.length && !r.levelGap);
  const first = exact[0];
  if (!first || target.carryContested || blocked(target)) return first;
  if (exact.includes(target)) return target;
  if (target.sell.length || target.buy.length !== 1) return first;
  return exact.find(r => r.score === first.score && !blocked(r)
    && r.removeFrom.length <= first.removeFrom.length
    && carryOf(r.comp) === carryOf(target.comp)) || first;
}

// A transition is a shopping list, not a claim that the shop will offer it.
// Never count a sale as funding, and never assume the player can strip a unit.
function later(row, name) {
  const parts = [];
  if (row.comp.lineup_level) parts.push("Level " + row.comp.lineup_level);
  if (row.buy.length) parts.push("Add " + row.buy.slice(0, 3).map(name).join(", ")
    + (row.buy.length > 3 ? " +" + (row.buy.length - 3) : ""));
  if (row.cost != null) parts.push(row.cost + "g for units");
  if (row.xpGold) parts.push(row.xpGold + "g for next level");
  if (row.missingGold) parts.push("At least " + row.missingGold + "g short");
  if (row.rules.length) parts.push("Unlock " + list.format(row.rules.map(r => r.name))
    + " first. " + row.rules[0].requirement);
  if (blocked(row)) parts.push("Remover needed to move gear off " + name(blocked(row).from.id));
  if (row.removeFrom?.length) parts.push("Use a remover on " + row.removeFrom.map(name).join(", ") + " after finding replacements");
  if (row.carryContested) parts.push("Scout the contested carry first");
  return parts.join(" · ");
}

function shoppingTip(row, game, name) {
  const first = [carryOf(row.comp), ...row.moves.map(m => m.to?.id), ...row.buy]
    .find(id => row.buy.includes(id) && !row.contested.includes(id));
  if (!first) return "Scout contested units before spending gold.";
  const swap = row.sell.length === 1 && !investment(game, row.sell[0]);
  return "Look for " + name(first) + " first. " + (swap
    ? "Buy before replacing " + name(row.sell[0]) + "."
    : "Keep upgraded units until the replacements are stronger.");
}

function scout(game, id, name) {
  const n = game.copies?.[id];
  const count = n ? " You have " + n + (n === 1 ? " copy." : " copies.") : "";
  const advice = n >= 9 || game.stars?.[id] === 3 ? "The three-star is complete. Spend on your frontline."
    : n === 8 ? "One copy to go. Scout before rolling for the last one."
    : "Scout other boards before rolling. Finish uncontested pairs first.";
  return name(id) + " is contested." + count + " " + advice;
}

// Use the same board and holder evidence in the two modes. The item target
// can inform a future route, but never becomes the current board by itself.
export function roundPlan({ available, game, championMeta = {}, itemMeta = {}, best, plan }) {
  const { owned, form, stars, copies } = game;
  if (!owned.length) return null;
  const name = id => championMeta[id]?.name || id;
  const top = available[0];
  const target = available.find(r => r.comp.sig === best?.sig) || top;
  const exact = currentBoard(available, target);
  const held = (top?.moves || []).map(m => m.from?.id).filter(Boolean);
  const holder = [...new Set(held)].sort((a,b) =>
    held.filter(id => id === b).length - held.filter(id => id === a).length)[0];
  const level = Number(game.level);
  const spaces = level - owned.length - Number(owned.includes(BARON));
  const danger = pressured(game);
  const stage = Number(game.stage?.split("-")[0]);
  const early = stage ? stage < 3 : level > 0 && level <= 5;
  const carry = exact ? carryOf(exact.comp) : target && carryOf(target.comp);
  const anchor = holder || (owned.includes(carry) ? carry : null);
  const focus = anchor ? name(anchor) : "";
  const pair = owned.find(id => [2, 8].includes(copies?.[id]) && !game.contested.includes(id));
  const protect = pair ? "Look for one more " + name(pair) + " before buying XP."
    : "Upgrade " + (focus && stars?.[anchor] !== 3 ? focus + " or your frontline" : "your frontline") + " before buying XP.";
  const current = exact?.comp.name || (focus ? focus + " core" : "Current board");
  const play = { title: current, units: owned,
    detail: holder ? "Keep your items on " + name(holder) + " for now."
      : "Keep your strongest units in play." };
  const hold = { title: "Improve this board", detail: "Finish upgrades before committing to a new lineup." };
  const result = (next, upgrade) => ({
    play, next, upgrade: upgrade ? { title: upgrade.comp.name, detail: later(upgrade, name) } : hold,
  });
  if (level && spaces < 0) {
    play.title = "Board and bench";
    play.detail = "The selected champions need more slots than your level provides.";
    return result("Field your strongest upgraded units. Select only active units in Owned to compare the current board.");
  }
  const urgentSlot = danger && spaces > 0;
  const fill = spaces > 1 ? "Fill the open slots with your strongest spare units."
    : "Fill the open slot with your strongest spare unit.";
  const survive = fill + " " + (pair ? "Finish " + name(pair) + " if offered and affordable."
    : "Spend only on upgrades you can field this fight.");
  if (!target) return result(urgentSlot ? survive
    : "Check missed unlocks and keep your strongest units. No eligible sample matches yet.");
  const stretch = target.retained < .5 && !early && owned.length >= 4;
  if (stretch && !urgentSlot) {
    const replacement = target.moves.find(m => m.from?.id === holder && m.to && m.to.id !== holder)?.to.id;
    const cue = replacement && !target.rules.some(rule => rule.id === replacement)
      ? " If " + name(replacement) + " appears, compare the upgrade before moving items."
      : " Finish pairs and wait for a closer fit.";
    return result("Keep your frontline" + (focus ? " and " + focus + "’s items" : "")
      + ". This build replaces " + target.sell.length + " units." + cue);
  }
  // A single free slot can support a direct upgrade. A full board must
  // first earn its extra level. Prefer extensions preserving the same carry.
  const extra = available.filter(r => r.buy.length === 1 && !r.sell.length
    && (!exact || carryOf(r.comp) === carryOf(exact.comp)));
  const future = extra.find(r => r.comp.plan?.late && !r.rules.length)
    || extra.find(r => r.comp.plan?.late) || extra[0];
  const path = exact || target;
  const extension = available.find(r => r.comp.lineup_ids.length === path.comp.lineup_ids.length + 1
    && carryOf(r.comp) === carryOf(path.comp) && includesAll(r, path.comp.lineup_ids));
  const upgrade = exact ? future : target.levelGap || target.rules.length || target.missingGold || blocked(target)
    ? target : extension || (target.buy.length ? target : null);
  const contested = [anchor, carry, carryOf(target.comp)].find(id => game.contested.includes(id));
  if (contested && !urgentSlot) return result(scout(game, contested, name), upgrade);
  // An affordable addition can fill a slot even without an exact sample.
  // Never ask a player under pressure to bank gold for a future buy.
  if (urgentSlot || (spaces > 0 && exact)) {
    const ready = r => !r.carryContested && !r.rules.length && r.levelGap === 0
      && r.cost != null && r.missingGold === 0 && !blocked(r)
      && (r.buy[0] !== BARON || spaces >= 2);
    const open = extra.includes(target) && ready(target) ? target : extra.find(ready);
    if (open) {
      return result("Add " + name(open.buy[0]) + " for " + open.cost + "g if offered. Use your best spare unit until then.", open);
    }
    if (urgentSlot) return result(survive, future || (!stretch && upgrade));
    return result(fill + " " + (future?.missingGold && !future.rules.length
      ? "Save at least " + future.missingGold + "g more for " + name(future.buy[0]) + "."
      : "Check unlocks and gold before buying the upgrade."), future);
  }
  const moves = target.moves;
  if (blocked(target)) {
    const from = name(blocked(target).from.id);
    return result("Keep " + from + " equipped. Moving those items requires a remover while you keep " + from + ". "
      + (danger ? "Stabilise at this level." : "Wait for a safe transfer."), target);
  }
  const gate = target.rules.find(r => r.id === carryOf(target.comp)) || target.rules[0];
  if (early && gate && !danger) {
    const temporary = gate.equipTrait && target.sell.find(id => championMeta[id]?.traits?.includes(gate.equipTrait)
      && !investment(game, id) && !held.includes(id));
    const hint = temporary ? "Use " + name(temporary) + " as the temporary holder. Sell only when replacements can take the items." : gate.hint;
    return result("Unlock " + gate.name + " first. " + gate.requirement + " " + hint, target);
  }
  const craft = (plan?.crafts || best?.match?.gear || []).find(g => !g.held && owned.includes(g.holder.id));
  if (craft && danger && !target.rules.length && !plan) {
    const slots = moves.filter(m => m.from?.id === craft.holder.id)
      .reduce((sum, m) => sum + slotsNeeded(m.id, itemMeta[m.id]), 0);
    if (slots + slotsNeeded(craft.id, itemMeta[craft.id]) <= 3)
      return result("Craft " + (itemMeta[craft.id]?.name || craft.id) + " for " + name(craft.holder.id)
        + " if there’s room. " + protect, upgrade);
  }
  if (danger) {
    if (gate) {
      const bridge = target.sell.length ? "Keep " + list.format(target.sell.map(name)) + " in play. " : "";
      if (gate.bank && game.gold !== "" && Number(game.gold) < gate.bank) {
        hold.title = focus ? "Upgrade " + focus + " and the frontline" : "Finish current pairs";
        hold.detail = gate.name + " needs " + gate.bank + "g after combat. You are " + (gate.bank - Number(game.gold))
          + "g short. Revisit only if the unlock is confirmed.";
        return result(bridge + "Skip the " + gate.name + " quest for now. " + protect);
      }
      return result(bridge + "Stabilise here. Skip the " + gate.name + " quest for now. " + protect, target);
    }
    const temp = moves.find(m => m.from && m.to && target.sell.includes(m.from.id) && target.buy.includes(m.to.id));
    if (temp) return result("Keep " + name(temp.from.id) + " equipped. Spend on frontline pairs and take "
      + name(temp.to.id) + " if offered. Wait for an upgrade before moving items.", target);
    return result("Stabilise at your current level. " + protect, upgrade);
  }
  if (target.missingGold) return result("Keep your board and save at least " + target.missingGold + "g more before switching.", target);
  if (gate) return result("Check " + gate.name + "’s unlock before rolling. " + gate.requirement, target);
  if (pair) return result(protect, upgrade);
  if (form === "close" && target.levelGap) return result("Finish a frontline upgrade first. Buy XP when the next slot adds a unit you can field.", target);
  if (target.levelGap && form === "winning" && target.xpGold && target.missingGold === 0)
    return result("If the next slot improves your board, spend " + target.xpGold + "g on XP. Reserve " + target.cost + "g for units.", target);
  const transfer = moves.find(m => m.from && m.to && m.to.id !== m.from.id);
  if (transfer) return result("Keep " + name(transfer.from.id) + " equipped until " + name(transfer.to.id)
    + " is ready. " + (transfer.remover ? "Use a remover for the transfer." : "Buy the replacement before selling."), target);
  if (target.levelGap) return result("Keep your frontline upgraded. Build toward level " + target.comp.lineup_level
    + " only while winning fights.", target);
  if (target.buy.length && target.cost != null) return result(shoppingTip(target, game, name), upgrade);
  return result("Keep your carry and frontline upgraded. Save gold for the next useful slot.", upgrade);
}
