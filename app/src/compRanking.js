// Style describes the sampled finish. Reroll evidence takes precedence
// over the final level, since a reroll board can also reach level 8 or 9.
export function playstyle(comp) {
  const levels = comp.levels || [];
  const level = comp.profile?.finish_level ?? levels.reduce((a, b) =>
    !a || b.pct > a.pct ? b : a, null)?.level;
  if (comp.profile?.reroll || (level && level <= 7 && !comp.profile)) return "Reroll";
  if (level >= 9) return "Fast 9";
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
export const normalize = (value) => value.toLowerCase().replace(/['’]/g, "").trim();

export function selectComps(rows, { query, tier, style, minimum, sort, saved }) {
  const words = normalize(query).split(/\s+/);
  return rows.filter((c) =>
    (!saved || saved.has(c.sig)) && c.n >= minimum
    && (!tier || tier === c.tier) && (!style || style === c.style)
    && words.every((word) => c.search.includes(word))
  ).sort((a, b) => (a[sort.key] - b[sort.key]) * (sort.asc ? 1 : -1)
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
