// Style describes the sampled finish. Reroll evidence takes precedence
// over the final level, since a reroll board can also reach level 8 or 9.
export function playstyle(comp) {
  const levels = comp.levels || [];
  const level = comp.profile?.finish_level ?? levels.reduce((a, b) =>
    !a || b.pct > a.pct ? b : a, null)?.level;
  if (comp.profile?.reroll || (level && level <= 7 && !comp.profile)) return "Reroll";
  if (level >= 10) return "Level 10 Cap";
  if (level === 9) return "Level 9";
  return level ? `Level ${level}` : "";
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

export function selectComps(rows, { query, tier, style, minimum, sort, saved }) {
  const term = searchTerm(query);
  const words = term.split(/\s+/);
  const relevance = c => !term ? 0 : normalize(c.name) === term ? 2 : normalize(c.name).includes(term) ? 1 : 0;
  return rows.filter((c) =>
    (!saved || saved.has(c.sig)) && c.n >= minimum
    && (!tier || tier === c.tier) && (!style || style === c.style)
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
