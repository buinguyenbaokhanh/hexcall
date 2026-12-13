import { lineupUnits, normalize } from "./compRanking.js";

const readable = name => name && !/^(DA_|TFT\d*_)/i.test(name);
const words = text => " " + normalize(text).replace(/[^a-z0-9]+/g, " ").trim() + " ";
const family = name => normalize(name).replace(/\++$/, "").replace(/ (ii|iii)$/, "");
const variants = (a, b) => a.family === b.family || a.aug.variants?.includes(b.id) || b.aug.variants?.includes(a.id);
const common = (a, b) => a.some(id => b.includes(id));

// Effect-based ideas only. A matching lineup is evidence of a play style,
// never evidence of an augment pick. Keep this separate from board counts.
export function augmentMatches(stats = {}, {
  augmentMeta = {}, itemMeta = {}, traitMeta = {}, championMeta = {}, fitScore,
} = {}) {
  const boards = Object.values(stats?.comps || {}).map(comp => {
    const board = lineupUnits(comp, championMeta, itemMeta);
    const active = new Set(board.flatMap(u => championMeta[u.id]?.traits || []));
    const traits = (comp.traits || []).filter(t => (t.pct ?? 1) >= .5
      && (!active.size || active.has(t.display || traitMeta[t.name]?.name)));
    return { ...comp, board, traits, items: [...new Set(board.flatMap(u => u.items || []))] };
  });
  const ids = new Set([...Object.keys(stats?.items || {}), ...boards.flatMap(b => b.items)]);
  const components = new Set([...ids].flatMap(id => itemMeta[id]?.recipe?.map(p => p.id) || []));
  const items = [...new Set([...ids, ...components])].filter(id => readable(itemMeta[id]?.name));
  // Trait metadata is also indexed by its display name. Keep the stable ID.
  const traitNames = new Map();
  for (const [id, meta] of Object.entries(traitMeta)) {
    if (meta?.name && (id !== meta.name || !traitNames.has(meta.name))) traitNames.set(meta.name, id);
  }
  const itemNames = items.map(id => [id, words(itemMeta[id].name).trimEnd()]);
  const entries = new Map();
  for (const [id, aug] of Object.entries(augmentMeta)) {
    if (!readable(aug?.name)) continue;
    const { champions = [], traits = [] } = aug.refs || {};
    const text = words(aug.description);
    // "Ionic Spark" can refer to either an item or a trait in the same set.
    const explicit = itemNames.filter(([key, phrase]) => (text.includes(phrase + " ") || text.includes(phrase + "s "))
      && !text.includes(" radiant" + phrase) && !text.includes(" prismatic" + phrase)
      && !traits.includes(traitNames.get(itemMeta[key].name))).map(([key]) => key);
    const links = { traits: new Map(), items: new Map() };
    const add = (kind, key, weight) => {
      const scores = links[kind];
      scores.set(key, (scores.get(key) || 0) + weight);
    };
    for (const key of traits) add("traits", key, 10);
    for (const key of explicit) add("items", key, 10);
    for (const unit of champions) {
      for (const name of championMeta[unit]?.traits || []) {
        if (traitNames.has(name)) add("traits", traitNames.get(name), 2);
      }
    }
    const pool = /artifact anvil|random artifact|choose .*? artifacts/i.test(text) ? "artifact"
      : /radiant items? |radiant lucky item chest/i.test(text) && !explicit.length ? "radiant"
      : /random emblems? /i.test(text) ? "emblem" : null;
    if (pool || explicit.length) {
      for (const key of items) {
        if (itemMeta[key].recipe?.some(p => explicit.includes(p.id))) add("items", key, traits.length ? 1 : 2);
        if (pool && key.toLowerCase().includes(pool)) add("items", key, .5);
      }
    }

    // Broad effects like "gain a random item" fit virtually every board.
    // Require a named link or a specific levelling, reroll or unit-cost goal.
    const cost = /\b([1-5])-cost\b/i.exec(aug.description)?.[1];
    const reroll = /reroll|refresh|3-star/i.test(aug.description);
    const level = /\bxp\b|experience|level (?:9|10)\b/i.test(aug.description);
    const econ = /gain [1-9]\d+ gold|interest (?:you earn|is increased)/i.test(aug.description);
    const fits = boards.filter(b => {
      if (traits.length && !b.traits.some(t => traits.includes(t.name))) return false;
      if (!traits.length && champions.length && !b.board.some(u => champions.includes(u.id))) return false;
      if (traits.length || champions.length) return true;
      if (common(explicit, b.items)) return true;
      if (cost && !b.board.some(u => u.carry && championMeta[u.id]?.cost === Number(cost))) return false;
      if (reroll && b.profile?.reroll) return true;
      if (!reroll && !level && !econ && !cost) return false;
      if (level || econ) return b.profile?.finish_level >= 9 && (!fitScore || fitScore(aug, b).score >= 2);
      return cost && !reroll;
    });
    for (const b of fits) {
      for (const t of b.traits) add("traits", t.name, (t.pct ?? 1) / fits.length);
      for (const key of b.items) add("items", key, 1 / fits.length);
    }
    // Distinct, recurring effects can suggest related augments even when
    // there is no defensible reason to recommend a particular trait or item.
    const topics = text.match(/\b(?:critical strike|mana|training dummy|omnivamp|front row|back row|attack speed|damage amp|armor and magic resist|win streak|loot orb|component anvil|magnetic remover)\b/g) || [];
    if (/after \d+ seconds of combat/.test(text)) topics.push("long combat");
    if (/random (?:item )?components?\b/.test(text)) topics.push("components");
    entries.set(id, { id, aug, family: family(aug.name), links, traits, champions,
      explicit, level, econ, reroll, cost, pool, topics });
  }

  function related(a, b) {
    if (variants(a, b)) return 0;
    if (common(a.traits, b.traits)) return 5;
    if (a.traits.length && b.traits.length) return 0;
    if (common(a.champions, b.champions)) return 4;
    if (a.explicit.some(key => !components.has(key) && b.explicit.includes(key))) return 3;
    if (common(a.explicit, b.explicit)) return 2;
    if (a.traits.length || b.traits.length || a.champions.length || b.champions.length) return 0;
    if (a.cost && b.cost && a.cost !== b.cost) return 0;
    if (a.cost && a.cost === b.cost) return 2;
    if (a.pool && a.pool === b.pool) return 2;
    if (common(a.topics, b.topics)) return 1;
    return Number((a.level && (b.econ || b.level)) || (a.econ && b.level) || (a.reroll && b.reroll));
  }

  const cache = new Map();
  return (kind, id) => {
    const key = kind === "traits" ? traitNames.get(traitMeta[id]?.name) || id : id;
    const address = `${kind}:${key}`;
    if (cache.has(address)) return cache.get(address);
    const source = kind === "augments" && entries.get(id);
    const top = (type, meta) => source ? [...source.links[type]]
      .filter(([key]) => readable(meta[key]?.name))
      .sort(([a, x], [b, y]) => y - x || (stats?.[type]?.[b]?.n || 0) - (stats?.[type]?.[a]?.n || 0))
      .slice(0, 3).map(([key]) => key) : [];
    const augments = [];
    const ranked = [...entries.values()].map(e => [e, source ? related(source, e) : e.links[kind]?.get(key)])
      .filter(([, weight]) => weight > 0).sort((a, b) => b[1] - a[1]);
    for (const [entry] of ranked) {
      if (augments.some(key => variants(entries.get(key), entry))) continue;
      augments.push(entry.id);
      if (augments.length === 3) break;
    }
    const result = { items: top("items", itemMeta), traits: top("traits", traitMeta), augments };
    cache.set(address, result);
    return result;
  };
}
