import { comparePlans } from "./planRanking.js";

/**
 * Match the catalogue's effect text and references to measured board profiles.
 * The match data contains no augment choices. Fit is a rule of thumb used for
 * ordering and explanations only, never a change to a placement statistic.
 */
const TYPE_RULES = [
  ["Econ",    /\bgold\b|interest|income|econom/i],
  ["Items",   /\bitem|component|anvil|emblem|artifact/i],
  ["Combat",  /damage|attack|health|armor|shield|heal|resist|crit/i],
  ["Scaling", /each round|per round|stacks|permanently|over time|grows/i],
  ["Reroll",  /reroll|refresh|shop odds|\brolls? (?:the |your )?shop/i],
  ["Level",   /\blevel|\bxp\b|experience/i],
];

export function augmentTypes(aug) {
  const text = `${aug?.name || ""} ${aug?.description || ""}`;
  return new Set(TYPE_RULES.filter(([, re]) => re.test(text)).map(([t]) => t));
}

const W_CHAMPION = 5;
const W_TRAIT = 4;
const W_TYPE = 2;
const list = new Intl.ListFormat("en");

export function fitScore(aug, comp, { championNames = {}, traitNames = {} } = {}) {
  const p = comp?.profile;
  if (!aug || !p) return { score: 0, reasons: [] };

  const reasons = [];
  let score = 0;

  // Profiles include occasional substitutions. Prefer the visible roster
  // and common traits so a suggested match is verifiable on the board.
  const traits = aug.refs?.traits || [];
  const champions = aug.refs?.champions || [];
  const traitHits = traits.filter((id) => comp.traits?.length
    ? comp.traits.some((t) => t.name === id) : p.trait_ids?.includes(id));
  const champHits = champions.filter((id) => comp.board?.length
    ? comp.board.some((u) => u.id === id) : p.champion_ids?.includes(id));

  // A trait-specific effect shouldn't match an unrelated board simply
  // because its description also contains "damage" or "gold".
  if (traits.length && !traitHits.length) return { score: 0, reasons: [] };
  if (traitHits.length) {
    score += W_TRAIT * traitHits.length;
    reasons.push(`This comp runs ${list.format(traitHits.map((id) => traitNames[id] || id))}.`);
  }
  if (champHits.length) {
    score += W_CHAMPION * champHits.length;
    reasons.push(`The board includes ${list.format(champHits.map((id) => championNames[id] || id))}.`);
  }
  if (traits.length || champions.length) return { score, reasons };

  const types = augmentTypes(aug);
  if ((types.has("Econ") || types.has("Level")) && p.finish_level >= 9) {
    score += W_TYPE;
    reasons.push(`Economy or XP effects can help reach level ${p.finish_level}.`);
  }
  if (types.has("Reroll") && p.reroll) {
    score += W_TYPE;
    reasons.push(p.three_stars?.length
      ? `Reroll targets include ${list.format(p.three_stars)}.`
      : "This comp often rerolls for three-star units.");
  }
  if (types.has("Items") && p.carry_items >= 3) {
    score += W_TYPE;
    reasons.push("The carry typically holds three items.");
  }
  if (types.has("Combat") && p.finish_level > 0 && p.finish_level <= 8 && !p.reroll) {
    score += 1;
    reasons.push(`A combat effect may suit this level ${p.finish_level} board.`);
  }

  return { score, reasons };
}

// Player fit takes priority over the sample-wide plan ranking.
export function rankComps(comps, augs, ctx) {
  const picked = augs.filter(Boolean);
  return comps
    .map((comp) => {
      const fitPer = picked.map((aug) => ({ aug, ...fitScore(aug, comp, ctx) }));
      const fit = fitPer.reduce((sum, match) => sum + match.score, 0);
      return { ...comp, fit, fitPer };
    })
    .sort((a, b) => (b.fit - a.fit) || comparePlans(a, b));
}

// The opening board is a useful reference point. A pivot needs both stronger
// fit and a better historical average, and becomes costly by the final slot.
export function pivotAdvice(anchor, ranked, slot) {
  if (!anchor?.fit) return null;
  const best = ranked[0];
  const anchorNow = ranked.find((c) => c.sig === anchor.sig) || anchor;

  if (!best || best.sig === anchor.sig) {
    return { kind: "reinforce", anchor: anchorNow };
  }
  const gain = anchorNow.avg_placement - best.avg_placement;
  if (slot >= 2 || gain <= 0.15 || best.fit <= anchorNow.fit) {
    return { kind: "hold", anchor: anchorNow, alternative: best, gain };
  }
  return { kind: "pivot", anchor: anchorNow, alternative: best, gain };
}
