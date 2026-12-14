// Keep the recognizable short labels on small screens. Recipes and artwork
// still come from the published set, including double-component recipes.
const SHORT_NAMES = {
  BFSword: "Sword", RecurveBow: "Bow", NeedlesslyLargeRod: "Rod",
  TearOfTheGoddess: "Tear", ChainVest: "Vest", NegatronCloak: "Cloak",
  GiantsBelt: "Belt", SparringGloves: "Gloves", Spatula: "Spatula", FryingPan: "Pan",
};

export function componentIndex(itemMeta, setNumber, items) {
  const components = new Map();
  const recipes = [];
  // The reference catalogue spans sets. Follow the namespace in the sample,
  // retaining current recipes even when a small region lacks item statistics.
  const ids = Object.keys(items || {});
  const useDA = ids.length ? ids.some((id) => id.startsWith("DA_")) : setNumber >= 18;
  for (const [id, meta] of Object.entries(itemMeta || {})) {
    if (meta?.recipe?.length !== 2 || !meta.recipe.every((c) => c?.id && c.id !== id)) continue;
    if (!items?.[id]) {
      const set = id.match(/^(?:DA_|TFT)(\d+)_/)?.[1];
      if (set && Number(set) !== Number(setNumber)) continue;
      if (useDA ? !id.startsWith("DA_") : !/^TFT\d*_Item_(?!Corrupted)/.test(id)) continue;
    }
    recipes.push({ ...meta, id, name: meta.name || id });
    for (const c of meta.recipe) {
      const key = c.id.split("_").pop();
      components.set(c.id, {
        ...c, meta: itemMeta[c.id], short: SHORT_NAMES[key] || c.name,
        order: Object.keys(SHORT_NAMES).indexOf(key),
      });
    }
  }
  return { components: [...components.values()].sort((a, b) => a.order - b.order), recipes };
}

export function missingFrom(have, recipe) {
  const pool = { ...have };
  return recipe.filter(({ id }) => {
    if (!pool[id]) return true;
    pool[id] -= 1;
    return false;
  });
}

export function adjustCounts(counts, parts, delta) {
  const next = { ...counts };
  for (const { id } of parts) {
    next[id] = (next[id] || 0) + delta;
    if (next[id] <= 0) delete next[id];
  }
  return next;
}

// Persist counts independently of recipes. A catalogue can be missing while
// loading or a regional sample can lack a previously selected item.
export function countsOf(items) {
  const counts = {};
  if (Array.isArray(items)) {
    for (const id of items) {
      if (typeof id === "string" && id && !(id in Object.prototype)) counts[id] = (counts[id] || 0) + 1;
    }
  }
  return counts;
}

function restoredCounts(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  // Corrupt session values must not allocate arbitrarily large arrays.
  return Object.fromEntries(Object.entries(value).filter(([id, n]) =>
    id && !(id in Object.prototype) && Number.isSafeInteger(n) && n > 0 && n <= 1000));
}

export function restoreInventory(scope, read) {
  const saved = read("hexcall:inventory:" + scope);
  if (saved?.counts) {
    return { counts: restoredCounts(saved.counts), previous: saved.previous ? restoredCounts(saved.previous) : null };
  }
  // An old Advisor draft could already contain a copy of Planner's items.
  // Keep the larger multiplicity of each ID so overlapping copies count once.
  const key = "hexcall:planner:" + scope;
  const counts = { ...restoredCounts(read(key)), ...restoredCounts(read(key + ":built")) };
  const board = countsOf(read("hexcall:advisor:" + scope + ":game")?.items);
  for (const [id, n] of Object.entries(board)) counts[id] = Math.max(counts[id] || 0, n);
  return { counts, previous: null };
}

export function inventoryView(counts, components, stats, itemMeta) {
  const componentIds = new Set(components.map(c => c.id));
  const have = {}, built = {}, items = [];
  for (const [id, n] of Object.entries(counts)) {
    if (componentIds.has(id) || (!components.length && id.startsWith("DA_Component_"))) have[id] = n;
    else if (!components.length || itemMeta?.[id] || stats?.item_names?.[id] || stats?.items?.[id]) built[id] = n;
    else continue;
    items.push(...Array(n).fill(id));
  }
  return { have, built, items };
}
