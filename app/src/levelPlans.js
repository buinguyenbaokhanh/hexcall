import { lineupProfile, rerollCost } from "./compRanking.js";
import { BARON, SERAPHINE, SONA, SONA_GOAL, unlockFor } from "./unlocks.js";

// These are illustrative progressions. Ranked data gives a final lineup and
// individual champion frequencies, never the sequence of shops or rounds.
// Stage labels are planning checkpoints, not sampled levelling timings.
const PACE = ["2-1", "2-5", "3-2", "4-1", "4-5", "5-5", "Late"];
const MAX_COST = [2, 2, 3, 4, 5, 7, 7];
const MAX_AT_COST = [2, 4, 3, 2, 2, 1, 2];

function rosterFor(comp, view, championMeta, target, carry) {
  const sample = new Map((view.units || []).map(u => [u.id, u]));
  const usual = new Set([...(comp.profile?.champion_ids || []), ...(comp.board || []).map(u => u.id)]);
  const targets = new Set(comp.profile?.three_stars || []);
  const main = comp.main_trait?.name || (view.traits || comp.traits || [])
    .find(t => t.name === comp.sig?.split(" :: ")[0])?.display;
  const sharedItems = new Set((view.top_items || Object.values(comp.item_uses || {}))
    .filter(item => item.holders?.some(h => h.id === carry))
    .flatMap(item => item.holders.map(h => h.id)));
  const roster = Object.entries(championMeta).map(([id, meta]) => {
    const unit = sample.get(id);
    const role = meta.role || meta.role_group || "";
    const tank = /tank/i.test(role);
    const front = meta.attack_range ? meta.attack_range <= 2 : /tank|fighter|assassin/i.test(role);
    return {
      id, name: meta.name || id, cost: meta.cost, tank, front, gate: unlockFor(id),
      type: role.split(" ")[0], traits: meta.traits || [], sharedItems: sharedItems.has(id),
      core: target.includes(id), partner: usual.has(id) || !!unit,
      rate: unit?.play_rate ?? (view.boards && unit?.n ? unit.n / view.boards : 0),
      reroll: targets.has(meta.name) || unit?.stars?.[3]?.pct >= 0.3,
    };
  });
  const related = new Set(roster.filter(u => u.core || u.partner || u.id === carry)
    .flatMap(u => u.traits));
  // Use low-cost substitutes from related traits when the whole sample
  // consists of expensive units. Never fill a spare slot with a boss.
  return roster.filter(u => Number.isInteger(u.cost) && u.cost > 0 &&
    (!u.gate || u.core) &&
    (u.cost <= 5 || u.core) &&
    (u.id === BARON ? u.core : !/baron[ _]?nashor|dummy|summon|golem|training[ _]?bot/i.test(u.id + " " + u.name)) &&
    (u.core || u.partner || u.id === carry || u.traits.some(t => related.has(t) || t === main)))
    .map(u => ({ ...u, primaryTrait: !!main && u.traits.includes(main) }));
}

// A ranked example can contain an unusually early quest champion. Apply
// the guide's cost and unlock thresholds to retained units as well as buys.
function questReady(u, level) {
  return !u.gate || (level >= Math.max(5, u.gate.level) && u.cost <= MAX_COST[level - 4]);
}

function canJoin(u, team, level) {
  // Only the ranked lineup can introduce Baron. Later levels keep him,
  // but a one-for-one flex swap can never make room for his second slot.
  if (u.id === BARON || !questReady(u, level)) return false;
  const cap = MAX_COST[level - 4];
  return u.cost <= cap && !team.some(v => u.name === v.name) &&
    (u.cost < cap || team.filter(v => v.cost === cap).length < MAX_AT_COST[level - 4]);
}

// Score only for assembling the example. These weights do not affect the
// comp's tier, placement, or any reported statistics.
function score(u, team, plan) {
  const { carry, previous, level } = plan;
  const common = u.traits.filter(t => team.some(v => v.traits.includes(t))).length;
  const front = team.filter(v => v.front).length;
  const sameDamage = !u.tank && carry && carry.type === u.type;
  return (u === carry ? 40 : 0) + (u.core ? 10 : u.partner ? 3 : 0)
    + u.rate * 4 + (u.reroll ? 2 : 0) + (u.primaryTrait ? 3 : 0)
    + (previous.includes(u) ? 2 : 0) + common * 1.6
    + (sameDamage && !team.includes(carry) ? 1.5 : 0)
    + (u.front && front < Math.ceil(level / 2) ? 1 : 0)
    + (level === 4 ? -u.cost : u.cost * 0.3);
}

function best(options, team, plan) {
  return options.reduce((a, b) => !a || score(b, team, plan) > score(a, team, plan) ? b : a, null);
}

function suggestedTeam(plan) {
  const { level, roster, previous, carry, sampleLevel } = plan;
  const team = level > sampleLevel ? previous.filter(u => questReady(u, level)) : [];
  const capacity = level - Number(team.some(u => u.id === BARON));
  const pick = (predicate) => {
    if (team.length >= capacity) return;
    const u = best(roster.filter(v => predicate(v) && canJoin(v, team, level)), team, plan);
    if (u) team.push(u);
  };
  // Reserve one backliner and a durable pair before filling flexible slots.
  if (!team.length && carry && roster.includes(carry) && canJoin(carry, team, level)) team.push(carry);
  if (!team.some(u => u.tank)) pick(u => u.tank);
  if (!team.some(u => !u.front)) pick(u => !u.front);
  const missing = 2 - team.filter(u => u.front).length;
  for (let i = 0; i < missing; i++) pick(u => u.front);
  for (let i = team.length; i < capacity; i++) pick(() => true);
  return team.length === capacity ? team : [];
}

function alternatives(team, plan) {
  const { roster, level, carry } = plan;
  const flexible = team.filter(u => u !== carry && u.id !== BARON).sort((a, b) =>
    score(a, team, plan) - score(b, team, plan));
  const options = [];
  const additions = new Set();
  for (const out of flexible) {
    const keep = team.filter(u => u !== out);
    if (keep.some(u => !questReady(u, level))) continue;
    const replaceFront = out.front && keep.some(v => !v.front);
    const suitable = roster.filter(u => u.front === replaceFront && !team.includes(u)
      && (u.partner || u.primaryTrait || u.traits.some(t => keep.some(v => v.traits.includes(t))))
      && (!out.tank || u.tank || keep.some(v => v.tank)) && canJoin(u, keep, level));
    const addition = best(suitable.filter(u => !additions.has(u.id)), keep, plan) || best(suitable, keep, plan);
    if (addition) additions.add(addition.id);
    if (addition) options.push(team.map(u => u === out ? addition : u));
    if (options.length === 2) break;
  }
  return options;
}

function nextMove(team, plan, holder) {
  const { carry, level } = plan;
  const fallback = team.includes(plan.fallback) ? plan.fallback : null;
  if (carry?.id === SONA) {
    if (level <= 6) return `Field 3 different Collab champions early. At ${SONA_GOAL}, you can replace them even before level 10.`;
    const interim = holder && holder !== carry ? holder : fallback;
    return `Use ${interim?.name || "your strongest damage dealer"} until Sona arrives. After ${SONA_GOAL}, you can drop the trio. Save 7 gold to buy Sona at level 10.`;
  }
  // The deadline is a stage, independent of the player's level. Leave a
  // playable fallback even when the final lineup includes Seraphine.
  if (level === 4 && plan.roster.some(u => u.id === SERAPHINE)) {
    return "Seraphine requires 4 rerolls before the Stage 2 carousel. If you missed that window, keep a substitute.";
  }
  const advice = teamAdvice(team, plan, holder, fallback);
  if (!team.some(u => u.id === SERAPHINE)) return advice;
  const missed = "If Seraphine is still locked after the Stage 2 carousel, keep a substitute. ";
  return missed + (advice.includes("Seraphine") ? "Otherwise, " + advice[0].toLowerCase() + advice.slice(1) : advice);
}

function teamAdvice(team, plan, holder, fallback) {
  const { carry, level, rollLevel } = plan;
  const tank = team.find(u => u.tank);
  if (carry?.gate && holder !== carry) {
    return (holder ? "Use " + holder.name + " for damage. " : "") + "Complete " + carry.name + "’s unlock before rolling for copies.";
  }
  if (carry?.gate && carry.cost >= 4) {
    return "Keep " + (fallback?.name || "your current carry") + " in play until you unlock " + carry.name +
      ". Save " + carry.cost + " gold for the first copy.";
  }
  // Filter before taking two. A flex swap can remove a quest or the second reroll target.
  const upgrades = plan.targets.filter(u => team.includes(u) && u.cost + 4 === rollLevel).slice(0, 2);
  const rollTargets = upgrades.map(u => u.name).join(" and ");
  if (upgrades.length && rollLevel === level) {
    const locked = upgrades.filter(u => u.gate && u.id !== SERAPHINE).map(u => u.name).join(" and ");
    const check = locked ? "Check that " + locked + " can appear in your shop. " : "";
    return check + "Roll spare gold for " + rollTargets + " if you have several copies. If contested, stop at two stars and buy XP.";
  }
  if (level === 4 && tank && holder && tank !== holder)
    return "Start " + tank.name + " in front. Use " + holder.name + " for damage.";
  if (level === 5 && rollLevel > level && rollTargets)
    return `Keep copies of ${rollTargets} and save gold to roll at level ${rollLevel}.`;
  if (level === 6 && tank) return "If you’re losing fights, upgrade " + tank.name + " before buying more XP.";
  if (carry && holder && holder !== carry && !carry.tank) {
    if (carry.cost > 5 && level >= 8)
      return "Build around " + holder.name + " first. Only chase " + carry.name + " with spare gold and health.";
    if (holder.sharedItems || holder.type === carry.type)
      return "Let " + holder.name + " hold damage items until you find " + carry.name + ".";
    return "Use " + holder.name + " for damage. Keep flexible components for " + carry.name + ".";
  }
  if (level > plan.sampleLevel) {
    const extra = team.find(u => !plan.previous.includes(u));
    if (extra) return extra.gate ? "Check that " + extra.name + " is available before adding this flex slot."
      : "Add " + extra.name + " as a flex slot once the core is upgraded.";
  }
  if (carry && holder === carry) {
    if (rollTargets && level > rollLevel)
      return `Only chase ${rollTargets} if you’re close to three stars. If copies are scarce, stop at two stars and strengthen your frontline.`;
    if (fallback && level === 10)
      return `Stay with ${fallback.name} if you’re losing HP. Only roll for ${carry.name} with spare gold.`;
    if (fallback)
      return `Keep a two-star ${fallback.name} until ${carry.name} is ready. If you’re losing fights, upgrade ${tank && tank !== carry ? tank.name : "your frontline"} before buying XP.`;
  }
  if (level === 7 && rollLevel && rollLevel < level)
    return "Keep your upgraded reroll units. Level up again if the next slot strengthens the team.";
  return level === 10 ? "Spend spare gold on two-star carry and frontline upgrades."
    : "Buy XP if you’re winning fights. Otherwise spend on two-star upgrades first.";
}

// Three checkpoints from the suggested lineups. Avoid claiming that ranked
// players followed this route, or that every interim champion shares items.
export function carryPath(plans, carryId) {
  const finish = plans.find(p => p.observed);
  if (!carryId || !finish?.ids.includes(carryId)) return [];
  const early = plans.find(p => p.level <= 5 && p.level < finish.level && p.holder);
  if (!early) return [];
  const mid = plans.findLast(p => p.level < finish.level && p.level >= 6 && p.level <= 8
    && p.holder && p.holder !== carryId);
  const path = [];
  if (early.holder !== carryId) path.push({ id: early.holder, label: early.compatible ? "Early Holder" : "Early Carry" });
  if (mid && mid.holder !== early.holder) path.push({ id: mid.holder, label: "Mid Carry" });
  path.push({ id: carryId, label: path.length ? "Final Carry" : "Carry Throughout" });
  return path;
}

function describe(team, plan, observed) {
  const { carry, previous } = plan;
  // A cheaper champion in the same damage role is a better interim holder
  // than the most frequent support. Favour demonstrated item overlap.
  const damage = team.filter(u => !u.tank);
  const fit = u => (u.type === carry?.type ? 3 : 0) + (u.sharedItems ? 2 : 0)
    + (u.front === carry?.front ? 1 : 0);
  const topFit = Math.max(...damage.map(fit));
  const holder = team.includes(carry) ? carry : best(damage.filter(u => fit(u) === topFit), [], plan);
  return {
    ids: team.map(u => u.id), observed, holder: holder?.id,
    compatible: !!holder && (holder.sharedItems || holder.type === carry?.type),
    add: team.filter(u => !previous.includes(u)).map(u => u.id),
    drop: previous.filter(u => !team.includes(u)).map(u => u.id),
    advice: nextMove(team, plan, holder),
  };
}

export function levelPlans({ comp = {}, view = {}, championMeta = {} } = {}) {
  view ??= {};
  championMeta ??= {};
  const target = view.lineup?.units || comp.lineup_ids || [];
  const sampleLevel = view.lineup?.level ?? comp.lineup_level;
  const carryId = view.carries?.[0]?.id ?? comp.profile?.carry ?? comp.board?.find(u => u.carry)?.id;
  // Advisor only has the published summary. Score the same core units and
  // play rates in Quick Start, even when the full guide includes extra flex
  // picks. Augment cuts have a carry_changed flag even when it's false.
  if (comp.profile?.champion_ids?.length && comp.board?.length && comp.lineup_ids?.length
      && view.carry_changed == null && (view.boards == null || view.boards === comp.n)
      && carryId === comp.profile.carry && sampleLevel === comp.lineup_level
      && target.length === comp.lineup_ids.length && target.every(id => comp.lineup_ids.includes(id))) {
    const board = target.map(id => comp.board.find(u => u.id === id) || { id });
    comp = { ...comp, board, profile: lineupProfile(comp, championMeta) };
    view = { units: board };
  }
  const roster = rosterFor(comp, view, championMeta, target, carryId);
  const carry = roster.find(u => u.id === carryId);
  const sampled = target.map(id => roster.find(u => u.id === id));
  const sampleSlots = target.length + Number(target.includes(BARON));
  const hasSample = sampleSlots === sampleLevel && new Set(target).size === target.length;
  const cost = rerollCost(comp, championMeta);
  // A flex unit can frequently reach three stars in a minority of boards.
  // Don't tell players to chase it when the displayed end board drops it.
  const targets = roster.filter(u => u.reroll && u.cost <= 3 && (!hasSample || u.core))
    .sort((a, b) => Number(b === carry) - Number(a === carry)
      || Number(b.cost === cost) - Number(a.cost === cost) || b.rate - a.rate);
  const roll = targets[0];
  const rollLevel = roll ? roll.cost + 4 : 0;
  const plans = [];
  let previous = [];
  let fallback;
  for (let level = 4; level <= 10; level++) {
    const available = level < sampleLevel ? roster.filter(u => u.cost <= 5) : roster;
    const plan = { level, roster: available, carry, previous, sampleLevel, rollLevel, targets, fallback };
    const observed = hasSample && level === sampleLevel;
    const team = observed ? sampled : suggestedTeam(plan);
    if (!team.length) continue;
    if (observed && sampled.some(u => !u)) {
      // Keep the real example usable when catalogue data is missing.
      const entry = { ids: target.slice(), observed, holder: carryId, add: [], drop: [], advice: "Use the ranked board as a reference." };
      return [{ level, stage: PACE[level - 4], ...entry, variants: [entry] }];
    }
    const main = describe(team, plan, observed);
    if (main.holder && main.holder !== carryId)
      fallback = team.find(u => u.id === main.holder);
    const variants = [main, ...alternatives(team, plan).map(t => describe(t, plan, false))];
    const stage = rollLevel && level === rollLevel + 1 ? "After rolls" : PACE[level - 4];
    plans.push({ level, stage, ...main, variants });
    previous = team;
  }
  return plans;
}
