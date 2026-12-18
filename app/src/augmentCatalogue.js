import { normalize } from "./compRanking.js";
import { augmentTypes } from "./fit.jsx";

// Merge effect variants unless they refer to different champions or traits.
export function catalogue(meta, ctx) {
  const entries = new Map();
  for (const [id, m] of Object.entries(meta || {})) {
    if (!m?.name || /^(DA_|TFT\d*_)/i.test(m.name)) continue;
    const units = (m.refs?.champions || []).map((key) => ctx.championNames[key] || key);
    const traits = (m.refs?.traits || []).map((key) => ctx.traitNames[key] || key);
    // Capitalization can distinguish two effects, e.g. Tons and TONS of Stats!
    const key = JSON.stringify([m.name, units, traits]);
    const previous = entries.get(key);
    const effects = previous?.effects || new Set();
    if (m.description) effects.add(m.description);
    if (!previous || (!previous.rarity && m.rarity)) {
      entries.set(key, { ...m, id, effects, units, traits, term: normalize(m.name) });
    }
  }
  return Array.from(entries.values(), (a) => {
    const description = [...a.effects].join("\n\n");
    const tags = [...a.traits, ...a.units, ...augmentTypes({ name: a.name, description })];
    return { ...a, tags, description, searchable: normalize([a.name, ...tags, description].join(" ")) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
