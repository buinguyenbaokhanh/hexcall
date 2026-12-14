// The aggregate can include a three-star flex unit that the displayed
// example doesn't field. Never recommend rolling for that unit here.
export function lineupProfile(comp, championMeta = {}) {
  const profile = comp.profile;
  if (!profile?.three_stars?.length || !comp.lineup_ids?.length) return profile;
  const names = new Set(comp.lineup_ids.map(id => championMeta[id]?.name ||
    comp.board?.find(u => u.id === id)?.name));
  const targets = profile.three_stars.filter(name => names.has(name));
  return targets.length === profile.three_stars.length ? profile
    : { ...profile, three_stars: targets, reroll: profile.reroll && targets.length > 0 };
}

// A late-game carry may replace the units a player actually rolled for.
// Only assign a cost to a known target or a group that shares a cost.
export function rerollCost(comp, championMeta = {}) {
  const targets = lineupProfile(comp, championMeta)?.three_stars || [];
  if (!targets.length) return null;
  const carry = championMeta[comp.profile?.carry];
  const valid = cost => Number.isInteger(cost) && cost >= 1 && cost <= 3;
  if (targets.includes(carry?.name) && valid(carry.cost)) return carry.cost;
  const roster = Object.values(championMeta);
  const costs = targets.map(name => roster.find(u => u.name === name)?.cost);
  return costs.every(valid) && new Set(costs).size === 1 ? costs[0] : null;
}

// These are reported finishing levels. The API doesn't give XP timings.
export function playstyle(comp, championMeta = {}) {
  const [first, second] = [...(comp.levels || [])].sort((a, b) => b.pct - a.pct);
  const profile = lineupProfile(comp, championMeta);
  const level = profile?.finish_level ?? first?.level;
  if (profile?.reroll || (level && level <= 7 && !profile)) {
    const cost = rerollCost(comp, championMeta);
    if (cost) return `${cost}-Cost Reroll`;
    return profile?.three_stars?.length > 1 ? "Mixed Reroll" : "Reroll";
  }
  if (first?.level === level && second?.pct >= .30 && Math.round((first.pct - second.pct) * 10000) <= 1000
      && Math.abs(first.level - second.level) === 1) {
    return `Level ${Math.min(first.level, second.level)}–${Math.max(first.level, second.level)}`;
  }
  if (level >= 10) return championMeta[comp.profile?.carry]?.cost >= 5 ? "Legendary Cap" : "Level 10 Cap";
  return level ? `Level ${level}` : "";
}

export const matchesStyle = (comp, style) =>
  !style || comp.style === style || (style === "Reroll" && comp.style?.endsWith("Reroll"));

export function styleOptions(rows) {
  const styles = new Set(rows.map(r => r.style).filter(Boolean));
  if (rows.some(row => matchesStyle(row, "Reroll"))) styles.add("Reroll");
  return [...styles].sort((a, b) => Number(a.endsWith("Reroll")) - Number(b.endsWith("Reroll"))
    || Number(b === "Reroll") - Number(a === "Reroll") || a.localeCompare(b, "en", { numeric: true }));
}

// Descriptive groups within a snapshot, independent of the percentile tiers.
// Some low-count levels are suppressed, so never rescale the available shares.
export const categories = {
  "Consistent": "At least 500 boards and 55% Top 4, without a strong skew toward late finishes.",
  "High Ceiling": "This sample leans toward late-game boards and more than 12.5% won.",
  "Situational": "Check the sample size, upgrades and item fit before committing. These boards fall outside the other two groups.",
};
export function rankingContext(comp) {
  const levels = comp.levels || [];
  const share = level => levels.find(l => l.level === level)?.pct || 0;
  const ten = share(10);
  const late = Math.min(1, share(9) + ten);
  // The feed rounds each share to four decimal places. Compare whole
  // basis points so a 61% + 29% split meets the 90% threshold.
  const skewed = Math.round(late * 10000) >= 9000 || ten >= .30;
  const category = skewed && comp.win_rate > .125 ? "High Ceiling"
    : !skewed && levels.length && comp.n >= 500 && comp.top4_rate >= .55 ? "Consistent"
    : "Situational";
  const notes = [];
  if (ten === 1) notes.push(`All ${comp.n.toLocaleString()} boards finished at level 10. The win rate only applies to this endgame board.`);
  else if (skewed) notes.push(ten >= .30 ? `${percent(ten)} of boards reached level 10. Budget for a late-game finish.`
    : `${percent(late)} of boards finished at level 9 or higher. Check your economy first.`);
  if (comp.n < 300) notes.push("Small sample. Results can shift as more games come in.");
  return { category, caution: notes.join(" ") };
}

const percent = (v, digits = 1) => `${(100 * v).toFixed(digits)}%`;
export const metrics = [
  { key: "avg_placement", label: "Avg. Place", format: (v) => v.toFixed(2), asc: true },
  { key: "play_rate", label: "Play Rate", format: (v) => percent(v, 2) },
  { key: "win_rate", label: "Win Rate", format: percent },
  { key: "top4_rate", label: "Top 4 Rate", format: percent },
  { key: "n", label: "Boards", format: (v) => v.toLocaleString("en-US") },
];
export const normalize = (value) => String(value ?? "").toLowerCase()
  .replace(/['’./&]/g, "").replace(/\s+/g, " ").trim();

const aliases = new Map(Object.entries({
  bb: "blue buff", ie: "infinity edge", jg: "jeweled gauntlet", gs: "giant slayer",
  bt: "bloodthirster", hoj: "hand of justice", lw: "last whisper", eon: "edge of night",
  rfc: "rapid firecannon", dcap: "rabadons deathcap", tf: "twisted fate", mf: "miss fortune",
  shojin: "shojin", qss: "quicksilver", db: "deathblade",
}));

// Expand only whole tokens. A search for "ie" should not match "Annie".
export const searchTerm = (query) => normalize(query).split(" ").map(s => aliases.get(s) || s).join(" ");
export function matchesSearch(label, query) {
  const text = normalize(label);
  return searchTerm(query).split(" ").every(word => text.includes(word));
}

export function lineupUnits(comp, championMeta = {}, itemMeta = {}) {
  const units = comp.board || [];
  if (!comp.lineup_ids?.length) return units;
  const observed = new Set(comp.lineup_ids);
  const carry = units.find(u => u.carry)?.id || comp.profile?.carry;
  const roster = units.filter(u => observed.has(u.id));
  for (const id of observed) {
    if (!roster.some(u => u.id === id)) roster.push({id, name: championMeta[id]?.name || id, icon: championMeta[id]?.icon});
  }
  return roster.map(u => {
    const equipped = u.items?.length;
    const choices = !equipped && u.id === carry ? Object.entries(comp.item_uses || {})
      .map(([id, item]) => ({ id, n: item.holders.find(h => h.id === u.id)?.n }))
      .filter(x => x.n && itemMeta[x.id]).sort((a,b) => b.n - a.n).slice(0,3).map(x => x.id) : [];
    return { ...u, carry: u.id === carry, popularItems: choices.length > 0,
      items: equipped ? u.items : choices };
  }).sort((a, b) => Number(b.carry) - Number(a.carry));
}

export function selectComps(rows, { query, tier, style, category, minimum, sort, saved }) {
  const term = searchTerm(query);
  const words = term.split(/\s+/);
  const relevance = c => !term ? 0 : normalize(c.name) === term ? 2 : normalize(c.name).includes(term) ? 1 : 0;
  return rows.filter((c) =>
    (!saved || saved.has(c.sig)) && c.n >= minimum
    && (!tier || tier === c.tier) && matchesStyle(c, style) && (!category || c.category === category)
    && words.every((word) => c.search.includes(word))
  ).sort((a, b) => relevance(b) - relevance(a) || (a[sort.key] - b[sort.key]) * (sort.asc ? 1 : -1)
    || b.n - a.n || a.name.localeCompare(b.name));
}

// Fixed colour stops keep a comp's results consistent across sorting, search
// and samples. Performance is centred on an evenly matched eight-player lobby.
const performance = ["#ff646f", "#ff966a", "#ffe17c", "#d9ee77", "#adf76c"];
const scales = {
  avg_placement: [[4.15, 4.35, 4.50, 4.70, 4.95], [...performance].reverse()],
  win_rate: [[.10, .113, .125, .14, .15], performance],
  top4_rate: [[.42, .46, .50, .525, .55], performance],
  // Popularity is separate from performance. Higher demand has a warmer hue.
  play_rate: [[0, .0025, .005, .01, .025], ["#ede8d4", "#f2e4ad", "#ffda76", "#ffa45f", "#ff855e"]],
};

export function metricColor(key, value) {
  if (!scales[key] || !Number.isFinite(value)) return "var(--dim)";
  const [stops, colors] = scales[key];
  const i = stops.findIndex(stop => value <= stop);
  if (i < 0) return colors.at(-1);
  if (!i || value === stops[i]) return colors[i];
  const mix = (value - stops[i - 1]) / (stops[i] - stops[i - 1]);
  return "color-mix(in srgb, " + colors[i] + " " + (mix * 100).toFixed(2) + "%, " + colors[i - 1] + ")";
}
