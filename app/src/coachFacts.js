import { buildUnlocks, carryOf, emptyGame, lineup, playable, pressured, shortOnGold } from "./boardAdvice.js";
import { comparePlans } from "./planRanking.js";

const count = (n, noun) => n.toLocaleString("en") + " " + noun + (n === 1 ? "" : "s");
const names = new Intl.ListFormat("en");
const share = row => (row.holder.n * 100 / row.n).toFixed(1) + "%";
const list = (ids, label) => names.format(ids.map(label));

// Follow the sort keys in rankForGame. Only compare actual neighbours in
// the same list. In particular a pinned board has no runner-up.
function advantage(comp, other, unit, item) {
  if (!other) return;
  const a = comp.match, b = other.match;
  if (a && b) {
    if (a.gear.length > b.gear.length) return "This lineup fits " + count(a.gear.length, "item type")
      + " while " + other.name + " fits " + b.gear.length + ".";
    if (a.heldCount > b.heldCount) return "This lineup uses more of your built items than " + other.name + ".";
    if (a.reachable && !b.reachable) {
      if (b.pending) return "Treat " + other.name + " as a later upgrade. Confirm " + b.pending.name + "’s unlock first. " + b.pending.requirement;
      return "This lineup fits your level and unit budget while keeping most of your board. " + other.name + " requires a harder transition.";
    }
    if (a.score < b.score && comp.plan && other.plan && comparePlans(comp, other) < 0) {
      return "Both builds fit about equally well. " + comp.name + " has the better Plan Rank (#"
        + comp.plan.rank + " vs #" + other.plan.rank + " for " + other.name + ").";
    }
    if (a.score > b.score && a.factors && b.factors) {
      const best = Object.keys(a.factors).sort((x, y) =>
        (a.factors[y] - b.factors[y]) - (a.factors[x] - b.factors[x]))[0];
      if (best === "levels" && b.pending && !a.pending) {
        return "Treat " + other.name + " as a later upgrade. Confirm " + b.pending.name + "’s unlock first. " + b.pending.requirement;
      }
      if (best === "items") {
        // Describe actual copies for the same item on both boards. The model
        // never has to guess which pairing the score came from.
        const left = a.gear.find(g => b.gear.some(h => h.id === g.id && h.value < g.value));
        const right = left && b.gear.find(g => g.id === left.id);
        if (right) return { itemId: left.id, text: unit(left.holder.id) + " held " + share(left) + " of "
          + item(left.id) + " copies here (" + left.holder.n + "/" + left.n + "). In " + other.name
          + ", " + unit(right.holder.id) + " held " + share(right) + " (" + right.holder.n + "/" + right.n + ")." };
      }
      return ({
        items: "The item and holder pairings score higher here than in ",
        units: "Your owned champions give this lineup an edge over ",
        contested: "Competition for your marked champions weighs more heavily against ",
        transition: "Your equipment, budget and remaining purchases favour this lineup over ",
        levels: "The level target is a smaller stretch here than in ",
        augments: "Your augment effects are a closer match here than in ",
      })[best] + other.name + ".";
    }
  }
  if (!a && comp.fit > other.fit) return "Your augment effects match this lineup more closely than " + other.name + ".";
  if ((a?.score ?? comp.fit) === (b?.score ?? other.fit) && comparePlans(comp, other) < 0) {
    if (comp.plan && other.plan) return "Fit is tied with " + other.name + ". Plan Rank breaks the tie.";
    if (comp.avg_placement < other.avg_placement)
      return "Fit is tied with " + other.name + ". A better average placement breaks the tie.";
  }
}

// Match copies, not just names. A fallback made of three individually
// popular items provides no evidence that any two were ever worn together.
function recordedPair(comp, gear, unit, item, knownItem) {
  for (const row of comp.board || []) {
    if (row.popularItems || !row.items?.length) continue;
    const held = gear.filter(g => g.holder.id === row.id);
    if (!held.length) continue;
    const remaining = row.items.slice();
    const found = [];
    for (const { id } of held) {
      const i = remaining.indexOf(id);
      if (i !== -1) found.push(...remaining.splice(i, 1));
    }
    if (held.length === 1 && found.length && gear.length === 1 && remaining.length && remaining.every(knownItem))
      return "A recorded " + unit(row.id) + " build pairs " + item(found[0]) + " with " + list(remaining, item) + ".";
    if (found.length < 2) continue;
    return unit(row.id) + " used " + list(found, item) + " together in a recorded build."
      + (remaining.length === 1 && held.length === 2 && knownItem(remaining[0]) ? " The third item was " + item(remaining[0]) + "." : "");
  }
}

function pivotFacts({ analysis, delay, unit, item, game }) {
  if (!analysis?.items.length) return [];
  const { source, routes, items } = analysis;
  const carry = carryOf(source);
  const avoid = source.match?.blocked?.includes(carry);
  const candidates = avoid ? routes.filter(r => !r.contested && !lineup(r.comp).includes(carry)) : routes;
  const route = candidates.find(r => playable(r.comp, game));
  if (!route && candidates.length) {
    const missed = buildUnlocks(candidates[0].comp, game).find(rule => rule.state === "missed");
    return [{ id: "missed", text: missed.name + " · " + missed.requirement }];
  }
  const facts = [];
  if (delay) facts.push({ id: "delay", text: "Wait on " + delay.craft.name + " to keep "
    + count(delay.gain, "more pivot") + " open with the remaining items." });
  if (!route) {
    facts.push({ id: "no_route", text: avoid
      ? "No reported pivot avoids " + unit(carry) + " without another contested carry."
      : "No other roster has a reported fit for these items. Check the holders before committing." });
    return facts;
  }
  const { comp, moves, matched, keep, add } = route;
  const move = moves.find(m => m.kind === "move") || moves.find(m => m.to);
  const gates = buildUnlocks(comp, game, [move?.to?.id]);
  const gate = gates.find(rule => rule.id === move?.to?.id || add.includes(rule.id));
  const transfer = move?.to && (move.kind === "stay" ? "Keep " + item(move.id) + " on " + unit(move.to.id)
    : move.from ? "Move " + item(move.id) + " from " + unit(move.from.id) + " to " + unit(move.to.id)
    : "Give " + item(move.id) + " to " + unit(move.to.id));
  facts.push({ id: "route", text: comp.name + (items.length === 1 ? " fits your item" : " fits " + matched + " of " + items.length + " items")
    + "." + (gate ? " " + gate.name + " · " + gate.requirement : "")
    + (transfer ? " " + transfer + (gate?.id === move.to.id ? " once unlocked." : ".") : "") });
  const gap = moves.find(m => !m.to);
  if (gap) facts.push({ id: "gap", text: item(gap.id) + (gap.kind === "blocked"
    ? " is locked on " + unit(gap.from.id) + ". You need a remover to switch holders."
    : gap.kind === "full" ? " has no compatible slot in " + comp.name + "."
    : " has no reported holder in " + comp.name + ".") });
  if (comp.match?.blocked?.length) facts.push({ id: "rivals", text:
    "You also marked " + list(comp.match.blocked, unit) + " as contested in " + comp.name + "." });
  if (add.length) facts.push({ id: "swap", text: "To switch to " + comp.name + ", "
    + (keep.length ? "keep " + count(keep.length, "champion") + " and " : "")
    + "look for " + list(add, unit) + "." });
  return facts;
}

// Every sentence is usable on its own. A model may select and order facts,
// but never calculate a rate, add another holder or change the recommendation.
export function coachFacts({ comp, runnerUp, plan, analysis, delay, game = emptyGame,
  stats = {}, itemMeta = {}, championMeta = {}, excluded }) {
  const unit = id => stats.champion_names?.[id] || championMeta[id]?.name
    || comp.board?.find(u => u.id === id)?.name || id;
  const knownItem = id => itemMeta[id]?.name || stats.item_names?.[id];
  const item = id => knownItem(id) || "this item";
  const { gear = [], keep = [], blocked = [], alternatives = [], unmatched = [] } = comp.match || {};
  const assigned = plan ? [...plan.crafts, ...plan.equipped] : gear;
  const carry = carryOf(comp);
  const fit = [], risk = [];
  const why = (id, text) => { if (text) fit.push({ id, text }); };
  const warn = (id, text) => risk.push({ id, text });
  if (excluded) why("excluded", excluded.name + " needs " + list(excluded.missing, p => p.name)
    + ". It didn’t count toward this match.");
  if (keep.length) why("owned", "You already have " + (keep.includes(carry) ? "the carry, " + unit(carry)
    : list(keep, unit)) + " for " + comp.name + ".");
  const pair = recordedPair(comp, assigned, unit, item, knownItem);
  why("pair", pair);
  const picks = comp.fitPer || [];
  const hit = picks.find(f => f.score > 0 && f.reasons?.length);
  if (hit) why("augment", hit.aug.name + " looks useful based on its effect. " + hit.reasons[0]);
  const edge = advantage(comp, runnerUp, unit, item);
  if (edge) fit.splice(Math.min(1, fit.length), 0, { id: "comparison", text: edge.text || edge });
  const holders = new Set();
  for (const row of assigned) {
    const total = comp.item_uses?.[row.id]?.n;
    if (!total || !row.holder?.n || edge?.itemId === row.id || holders.has(row.id)) continue;
    holders.add(row.id);
    why("holder_" + holders.size, unit(row.holder.id) + " held " + row.holder.n.toLocaleString("en")
      + " of " + total.toLocaleString("en") + " copies of " + item(row.id) + " in " + comp.name + ".");
  }
  if (plan?.equipped.length) why("built", "This combination leaves room for "
    + list(plan.equipped, r => item(r.id)) + " from your built items.");
  const urgent = buildUnlocks(comp, game).find(rule => rule.blocked || rule.expired);
  if (urgent) warn("unlock", urgent.name + " · " + urgent.requirement + " " + urgent.hint);
  if (blocked.length) warn("contested", "You marked " + list(blocked, unit) + " as contested. "
    + (blocked.includes(carry) ? "Scout for a different carry before chasing upgrades." : "Check for substitutes before rolling."));
  if (pressured(game)) warn("hp", (game.form === "losing" ? "After recent losses" : "At " + game.hp + " HP")
    + ", prioritise immediate upgrades over buying XP.");
  if (shortOnGold(game)) warn("gold", "With " + game.gold + " gold, save for interest unless an upgrade can go straight in.");
  const level = comp.profile?.finish_level;
  if (level && game.level && level > Number(game.level)) warn("levels",
    "The usual finish is level " + level + ", " + count(level - Number(game.level), "level") + " above your board.");
  if (alternatives.length) warn("slots", list(alternatives, g => item(g.id)) + " would require a free item slot.");
  if (unmatched.length) warn("unsupported", "No holder was reported here for " + list(unmatched, item) + ".");
  const bench = analysis?.items.filter(entry => !entry.holder && !unmatched.includes(entry.id)
    && !alternatives.some(row => row.id === entry.id)) || [];
  if (bench.length) warn("bench", "Check for a free holder before committing. This plan leaves "
    + list(bench, row => item(row.id)) + " unassigned.");
  if (picks.length) {
    const miss = picks.find(f => !f.score);
    warn("inferred", miss ? "No clear link between " + miss.aug.name + " and this lineup. The match uses other inputs."
      : "Augment fit comes from effect text. The sample contains no augment win rates.");
  }
  if (assigned.length > 1 && (!pair || assigned.length > 2 || new Set(assigned.map(g => g.holder.id)).size > 1)) warn("joint",
    "Holder counts describe each item separately. The full loadout may never have appeared together.");
  if (comp.n && Number.isFinite(comp.avg_placement)) {
    why("sample", comp.name + " averaged " + comp.avg_placement.toFixed(2) + " across " + count(comp.n, "board") + ".");
  }
  if (!risk.length && level && comp.levels?.some(r => r.level === level && r.pct < 1)) {
    const share = comp.levels.find(r => r.level === level).pct;
    warn("finish", (share * 100).toFixed(1) + "% of " + comp.name + " boards finished at level " + level
      + ". Keep a backup lineup if you can’t reach it.");
  }
  if (!risk.length) warn("scope", "Results cover the whole comp. Your exact lineup may perform differently.");
  const pivot = pivotFacts({ analysis, delay, unit, item, game });
  return { fit, risk, pivot };
}
