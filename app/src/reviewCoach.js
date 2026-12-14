import { analysePivots } from "./itemFlex.js";
import { carryOf, lineup } from "./boardAdvice.js";
import { isRecipe } from "./inventory.js";

const GOLD_THRESHOLD = 25; // Match the Riot review's elimination check.

export const habits = {
  contested: { title: "Scout Before Committing", question: "Did you scout for a second carry before committing?" },
  lateItems: { title: "Plan Your First Item", question: "Did you check for a usable item by Stage 3-2?" },
  lowHP: { title: "Protect HP Early", question: "Did you check your frontline before buying XP in Stage 3?" },
  missedUpgrades: { title: "Set a Roll Limit", question: "Did you decide when to stop before rolling for upgrades?" },
  gold: { title: "Spend Before Elimination", question: "Did you check for immediate upgrades when your HP got low?" },
  level: { title: "Plan the Next Level", question: "Did you name the unit you would add before buying XP?" },
  items: { title: "Keep Your Items Flexible", question: "Did you find a second holder before crafting a carry item?" },
  third: { title: "Plan Your Third Item", question: "Did you check your components for a third carry item before the next carousel?" },
  position: { title: "Scout the Final Fight", question: "Did you check the opposing carry before a late fight?" },
};
export const flagLabels = {
  contested: "Contested", lateItems: "Late Items", lowHP: "Lost HP Early", missedUpgrades: "Missed Upgrades",
};
export const ordinal = n => n + (["", "st", "nd", "rd"][n] || "th");

// Keep optional observations separate from missing information. In particular,
// a missing gold field says nothing about the player's spending.
export function cleanDetails(raw) {
  const result = {};
  for (const [field, min, max] of [["level", 2, 11], ["gold", 0, 999], ["stars", 1, 4]]) {
    const n = raw?.[field];
    if (Number.isInteger(n) && n >= min && n <= max) result[field] = n;
  }
  if (Array.isArray(raw?.items)) result.items = raw.items.filter(id =>
    typeof id === "string" && id.length > 0 && id.length < 160 && !(id in Object.prototype)).slice(0, 3);
  if (Array.isArray(raw?.flags)) result.flags = [...new Set(raw.flags.filter(id =>
    typeof id === "string" && Object.hasOwn(flagLabels, id)))];
  return result;
}

export function readGames(rows) {
  if (!Array.isArray(rows)) return [];
  const validId = n => Number.isSafeInteger(n) && n > 0 && n < 8.64e15;
  return rows.filter(g => typeof g?.sig === "string" && typeof g.name === "string"
    && Number.isInteger(g.place) && g.place >= 1 && g.place <= 8 && validId(g.at))
    .map(({ sig, name, place, at, details, goal, check, patch }) => ({
      sig, name, place, at, details: cleanDetails(details),
      patch: typeof patch === "string" ? patch : undefined,
      goal: validId(goal?.start) && typeof goal.kind === "string" && Object.hasOwn(habits, goal.kind)
        ? { start: goal.start, kind: goal.kind } : undefined,
      check: validId(check?.start) && typeof check.done === "boolean"
        ? { start: check.start, done: check.done, kind: typeof check.kind === "string" && Object.hasOwn(habits, check.kind) ? check.kind : undefined } : undefined,
    })).sort((a, b) => b.at - a.at);
}

// A practice run is anchored to the reviewed match. Only explicit check-ins
// count. Deleting or correcting a result recomputes progress from the journal.
export function practiceRun(games) {
  const goal = games.find(g => g.goal)?.goal;
  if (!goal) return null;
  const entries = games.filter(g => g.check?.start === goal.start).reverse().slice(0, 3);
  return { ...goal, ...habits[goal.kind], entries, done: entries.filter(g => g.check.done).length };
}

// Use observations from the selected game and earlier entries only.
export function coachingHistory(games, selected) {
  const history = games.filter(g => g.at <= selected.at);
  const recent = history.slice(0, 10);
  const same = history.filter(g => g.sig === selected.sig).slice(0, 10);
  const top = rows => rows.filter(g => g.place <= 4).length;
  const average = rows => rows.reduce((sum, g) => sum + g.place, 0) / rows.length;
  const marked = recent.filter(g => g.details?.flags?.length);
  const repeated = Object.keys(flagLabels).map(id => {
    const rows = marked.filter(g => g.details.flags.includes(id));
    return { id, count: rows.length, top: top(rows), total: marked.length };
  }).filter(row => row.count >= 2).sort((a, b) => b.count - a.count);
  const goldGames = recent.filter(g => g.place > 4 && g.details?.gold != null);
  const highGold = goldGames.filter(g => g.details.gold >= GOLD_THRESHOLD).length;
  return { same, average: same.length ? average(same) : null, top: top(same), repeated,
    highGold, goldGames: goldGames.length, repeatedGold: goldGames.length >= 3 && highGold >= 2 };
}

function alternate({ comp, carry, items, comps, itemMeta }) {
  if (!items.length) return null;
  // A new carry must actually replace the contested unit. Keep the Advisor's
  // holder evidence, duplicate-copy limits and slot rules.
  const options = [...comps.values()].filter(c => carryOf(c) && !lineup(c).includes(carry) && carryOf(c) !== carry);
  const routes = analysePivots({ source: comp, comps: options, itemMeta,
    items: items.map(id => ({ id, holder: { id: carry } })) });
  return routes[0] || null;
}

function carryEvidence(comp, carry, items, itemMeta) {
  if (!comp || !carry) return {};
  const observations = [];
  for (const [id, use] of Object.entries(comp.item_uses || {})) {
    const held = use.holders?.find(h => h.id === carry);
    if (held?.n > 0 && use.n >= held.n) observations.push({ id, n: held.n, total: use.n });
  }
  observations.sort((a, b) => b.n - a.n);
  const logged = observations.find(r => items.includes(r.id));
  const suggested = observations.find(r => isRecipe(r.id, itemMeta[r.id]));
  return { logged, suggested };
}

// The unit sample spans comps. Prefer a well-observed combination, never the
// lowest average from a small sample. A duplicate uses a second copy.
function matchingBuild(rows, items, itemMeta) {
  if (!rows || items.length < 2) return null;
  let best = null;
  for (const row of rows) {
    if (row.items?.length !== 3 || !(row.n >= 25) || !Number.isFinite(row.avg_placement)) continue;
    const left = [...row.items];
    for (const id of items) {
      const i = left.indexOf(id);
      if (i !== -1) left.splice(i, 1);
    }
    if (left.length !== 3 - items.length) continue;
    const third = left[0];
    if (third && !isRecipe(third, itemMeta[third])) continue;
    if (!best || row.n > best.n) best = { n: row.n, avg: row.avg_placement, third };
  }
  return best;
}

export function reviewMatch({ game, games, comps, stats, itemMeta = {}, championMeta = {} }) {
  const history = coachingHistory(games, game);
  const comp = comps.get(game.sig);
  const { flags = [], level, gold, stars, items = [] } = cleanDetails(game.details);
  const name = id => stats.champion_names?.[id] || championMeta[id]?.name || "your carry";
  const item = id => itemMeta[id]?.name || stats.item_names?.[id] || "this item";
  const carry = comp && carryOf(comp);
  const unit = carry ? name(carry) : "your carry";
  const { logged, suggested } = carryEvidence(comp, carry, items, itemMeta);
  const build = carry && matchingBuild(stats.unit_items?.[carry], items, itemMeta);
  const finish = comp?.profile?.finish_level;
  const behind = game.place > 4;
  // A self-reported issue beats a guess from placement. If several apply,
  // prioritise the one the player has also reported in other recent games.
  const flag = history.repeated.find(row => flags.includes(row.id))?.id || flags[0];
  let kind = flag;
  if (!kind && behind && gold >= GOLD_THRESHOLD) kind = "gold";
  if (!kind && behind && stars === 1) kind = "missedUpgrades";
  if (!kind && behind && level && finish > level) kind = "level";
  if (!kind && items.length) kind = build?.third ? "third" : "items";
  if (!kind && behind && history.repeated.length) kind = history.repeated[0].id;
  if (!kind && behind && gold == null && history.repeatedGold) kind = "gold";
  if (!kind && comp?.profile?.reroll && comp.profile.three_stars?.length) kind = "missedUpgrades";
  if (!kind && behind && suggested) kind = "items";
  if (!kind) kind = behind ? "lowHP" : "position";

  const repeat = history.repeated.find(row => row.id === kind);
  let evidence = flag ? "You marked “" + flagLabels[flag] + "” in this game." : "";
  if (repeat) evidence = "You marked “" + flagLabels[kind] + "” in " + repeat.count + " of "
    + repeat.total + " recent games with notes. " + (repeat.count - repeat.top) + " finished outside the top four.";
  let action, route, pairing, pane = "quick";
  switch (kind) {
    case "contested": {
      const rates = stats.comp_contested?.[game.sig];
      if (!repeat && comp && rates?.length) {
        const rivals = rates.reduce((sum, row) => sum + (row.others > 0 ? row.pct : 0), 0);
        evidence = "In the ranked sample, " + (Math.min(1, rivals) * 100).toFixed(1)
          + "% of " + comp.name + " boards faced a rival with the same carry and main trait.";
      }
      const gear = items.length ? items : suggested ? [suggested.id] : [];
      route = comp && carry && alternate({ comp, carry, items: gear, comps, itemMeta });
      action = "Scout before rolling for " + unit + ". If several players are buying the same units, check a backup carry first.";
      pane = "counters";
      break;
    }
    case "gold":
      evidence = history.repeatedGold
        ? "You had " + GOLD_THRESHOLD + "+ gold left in " + history.highGold + " of " + history.goldGames + " recent bottom-four games with gold logged."
        : "You finished " + ordinal(game.place) + " with " + gold + " gold. The final balance alone can’t tell us when you could have spent it.";
      action = "When one more loss could knock you out, check your pairs and buy upgrades you can field immediately before saving for interest.";
      break;
    case "missedUpgrades": {
      if (!evidence && stars === 1) evidence = (carry ? unit : "Your carry") + " finished at one star.";
      const targets = comp?.profile?.reroll && comp.profile.three_stars?.slice(0, 2);
      const target = targets?.length ? targets.join(" and ") : unit;
      if (!evidence) evidence = "This lineup often rerolls for " + target + ".";
      action = "Before rolling for " + target + ", count your pairs and set a gold limit. If copies are scarce, play your strongest upgrades and reassess.";
      pane = "units";
      break;
    }
    case "level": {
      const row = comp.levels?.find(r => r.level === finish);
      evidence = "You finished at level " + level + ". " + (Number.isFinite(row?.pct)
        ? (row.pct * 100).toFixed(1) + "% of ranked " + comp.name + " boards finished at level " + finish + "."
        : "The most common finish for " + comp.name + " was level " + finish + ".");
      action = "Before buying XP, name the unit that improves your board. If you’re losing HP quickly, upgrade your current team first.";
      pane = "levels";
      break;
    }
    case "lowHP":
      action = "Before spending on XP in Stage 3, check whether a two-star frontline unit can buy " + unit + " more time to deal damage.";
      break;
    case "lateItems":
      pairing = logged && isRecipe(logged.id, itemMeta[logged.id]) ? logged : suggested;
      action = "At 3-2, check what you can craft. " + (pairing
        ? "If the components fit, consider " + item(pairing.id) + " for " + unit + " or an early holder."
        : "If you’re losing HP, equip a useful item on a temporary holder.");
      break;
    case "third":
      evidence = "Across ranked comps, " + unit + " held both logged items with " + item(build.third)
        + " on " + build.n.toLocaleString("en") + " boards (avg. " + build.avg.toFixed(2) + ").";
      action = "If you have the same two items next game, check for these components before the carousel.";
      pairing = logged;
      break;
    case "items": {
      pairing = items.length ? logged : suggested;
      const focus = pairing?.id || items[0];
      if (build) evidence = "Across ranked comps, " + unit + " held these three items on "
        + build.n.toLocaleString("en") + " boards (avg. " + build.avg.toFixed(2) + ").";
      else if (!pairing) evidence = comp && carry
        ? "The sample has no reported pairing for " + item(focus) + " on " + unit + ". That leaves its performance uncertain."
        : "You logged " + item(focus) + ". There’s no ranked carry comparison for this lineup.";
      action = "Identify a second holder for " + item(focus)
        + " in case " + unit + " is contested.";
      route = comp && carry && alternate({ comp, carry, items: items.length ? items : [focus], comps, itemMeta });
      break;
    }
    default:
      evidence = "You finished " + ordinal(game.place) + " with " + game.name + ". Try one positioning check on your next top-four run.";
      action = "Scout the next opponent before a late fight. Check which side threatens " + unit + " and move your frontline to intercept.";
  }
  if (!evidence && pairing) {
    evidence = unit + " held " + pairing.n.toLocaleString("en") + " of " + pairing.total.toLocaleString("en")
      + " copies of " + item(pairing.id) + " in the ranked " + comp.name + " sample.";
  }
  if (!evidence) evidence = "Placement alone can’t explain a result. Add match details to focus the next review.";
  return { history, kind, title: habits[kind].title, evidence, action, route, pairing, third: kind === "third" ? build.third : null,
    pane, carry, unit, items, flags, level, gold, stars };
}
