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
  { key: "top4_rate", label: "Top 4", format: percent },
  { key: "win_rate", label: "Win Rate", format: percent },
  { key: "play_rate", label: "Play Rate", format: (v) => percent(v, 2) },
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
