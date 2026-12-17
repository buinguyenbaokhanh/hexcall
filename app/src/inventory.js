import emblemPairs from "../../pipeline/reference/emblems-set19.json" with { type: "json" };

// Snapshots generated before the pipeline knew these recipes can stay live
// during a patch transition. Use the same pairs and icons as the publisher.
export function withEmblemRecipes(meta, setNumber) {
  if (!meta || Number(setNumber) !== 19) return meta;
  let result = meta;
  for (const [part, pair] of Object.entries(emblemPairs)) {
    pair.forEach((id, column) => {
      const item = meta[id];
      if (!item || item.recipe?.length ||
          (id === "TFT_Emblem_CHANGEME" && item.name !== "Prodigy Emblem")) return;
      const keys = [column ? "DA_Component_FryingPan" : "DA_Component_Spatula", "DA_Component_" + part];
      if (!keys.every(key => meta[key]?.name)) return;
      if (result === meta) result = { ...meta };
      result[id] = { ...item, recipe: keys.map(key => ({ id: key, name: meta[key].name, icon: meta[key].icon })) };
    });
  }
  return result;
}

// Keep the recognizable short labels on small screens. Recipes and artwork
// still come from the published set, including double-component recipes.
const SHORT_NAMES = {
  BFSword: "Sword", RecurveBow: "Bow", NeedlesslyLargeRod: "Rod",
  TearOfTheGoddess: "Tear", ChainVest: "Vest", NegatronCloak: "Cloak",
  GiantsBelt: "Belt", SparringGloves: "Gloves", Spatula: "Spatula", FryingPan: "Pan",
};

export function componentName(part) {
  return SHORT_NAMES[part.id.split("_").pop()] || part.name;
}

export function isRecipe(id, meta) {
  return meta?.recipe?.length === 2 && meta.recipe.every(c => c?.id && c.id !== id);
}

export function componentIndex(itemMeta, setNumber, items) {
  const components = new Map();
  const recipes = [];
  // The reference catalogue spans sets. Follow the namespace in the sample,
  // retaining current recipes even when a small region lacks item statistics.
  const ids = Object.keys(items || {});
  // A Set 19 sample can contain only Prodigy's placeholder ID. In that case
  // choosing the legacy namespace would duplicate all ten components.
  const set19 = Number(setNumber) === 19;
  const useDA = set19 || (ids.length ? ids.some((id) => id.startsWith("DA_")) : setNumber >= 18);
  for (const [id, meta] of Object.entries(itemMeta || {})) {
    if (!isRecipe(id, meta)) continue;
    // Prodigy's match ID lacks the set and the DA prefix. Its recipe still
    // applies when the selected region has too few boards to report it.
    const set19Emblem = /^DA_\w+19_Emblem$/.test(id) ||
      (id === "TFT_Emblem_CHANGEME" && meta.name === "Prodigy Emblem");
    if (set19Emblem && !set19) continue;
    if (!set19Emblem && !items?.[id]) {
      const set = id.match(/^(?:DA_|TFT)(\d+)_/)?.[1];
      if (set && Number(set) !== Number(setNumber)) continue;
      if (useDA ? !id.startsWith("DA_") : !/^TFT\d*_Item_(?!Corrupted)/.test(id)) continue;
    }
    recipes.push({ ...meta, id, name: meta.name || id });
    for (const c of meta.recipe) {
      const key = c.id.split("_").pop();
      components.set(c.id, {
        ...c, meta: itemMeta[c.id], short: componentName(c),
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

export function componentList(counts, components) {
  return components.filter(c => counts[c.id]).map(c =>
    c.short + (counts[c.id] > 1 ? " × " + counts[c.id] : "")).join(", ");
}

export function adjustCounts(counts, parts, delta) {
  const next = { ...counts };
  for (const { id } of parts) {
    next[id] = (next[id] || 0) + delta;
    if (next[id] <= 0) delete next[id];
  }
  return next;
}

// Spend from a single pool so a later recipe can't reuse an earlier one's
// parts. The caller can commit the whole result as one undoable edit.
export function craftCombination(have, built, recipes) {
  const validId = id => typeof id === "string" && id && !(id in Object.prototype);
  const validCounts = counts => counts && typeof counts === "object" && !Array.isArray(counts)
    && Object.entries(counts).every(([id, n]) => validId(id) && Number.isSafeInteger(n) && n > 0);
  if (!Array.isArray(recipes) || !recipes.length || !validCounts(have) || !validCounts(built)) return null;
  const remaining = { ...have };
  const finished = { ...built };
  for (const row of recipes) {
    if (!validId(row?.id) || !Array.isArray(row.recipe) || !isRecipe(row.id, row)) return null;
    for (const part of row.recipe) {
      if (!validId(part?.id) || !remaining[part.id]) return null;
      if (--remaining[part.id] === 0) delete remaining[part.id];
    }
    finished[row.id] = (finished[row.id] || 0) + 1;
  }
  return { have: remaining, built: finished };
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

function plannerView(view) {
  const planKey = typeof view?.planKey === "string" && view.planKey;
  return {
    selected: typeof view?.selected === "string" && view.selected ? view.selected : null,
    tab: ["all", "ready", "close"].includes(view?.tab) ? view.tab : null,
    query: typeof view?.query === "string" ? view.query : "",
    ...(planKey ? { planKey } : {}),
    ...(view?.applied === true && planKey ? { applied: true } : {}),
    compare: typeof view?.compare === "string" ? view.compare : "",
  };
}

export function restoreInventory(scope, read) {
  const key = "hexcall:planner:" + scope;
  const saved = read("hexcall:inventory:" + scope);
  // Older versions persisted the view separately and only kept counts for
  // Undo. Once migrated, the combined snapshot is authoritative even on Clear.
  const view = plannerView(saved?.view === undefined ? read(key + ":view") : saved.view);
  if (saved?.counts) {
    const prior = saved.previous;
    const previous = prior ? {
      counts: restoredCounts(prior.counts ?? prior),
      view: prior.counts ? plannerView(prior.view) : view,
    } : null;
    return { counts: restoredCounts(saved.counts), view, previous };
  }
  // An old Advisor draft could already contain a copy of Planner's items.
  // Keep the larger multiplicity of each ID so overlapping copies count once.
  const counts = { ...restoredCounts(read(key)), ...restoredCounts(read(key + ":built")) };
  const board = countsOf(read("hexcall:advisor:" + scope + ":game")?.items);
  for (const [id, n] of Object.entries(board)) counts[id] = Math.max(counts[id] || 0, n);
  return { counts, view, previous: null };
}

export function inventoryReducer(draft, action) {
  const { counts, view, previous } = draft;
  switch (action.type) {
    case "restore":
      return action.draft;
    case "view": {
      // Browsing or typing after a craft should not consume its Undo.
      const next = typeof action.next === "function" ? action.next(view) : action.next;
      return { ...draft, view: plannerView({ ...view, planKey: null, applied: false, ...next }) };
    }
    case "undo":
      return previous ? { ...draft, ...previous, previous: null } : draft;
    case "replaceItems":
      // Board edits reset the search and tab. Keep a selected recipe while
      // items remain and keep the target comp even after the last removal.
      // Clear Board & Items explicitly resets both.
      return { ...draft, counts: countsOf(action.items), previous: { counts, view },
        view: plannerView(action.reset ? {} : {
          compare: view.compare, selected: action.items.length ? view.selected : null,
        }) };
    case "commit":
      return { ...draft, counts: { ...action.have, ...action.built }, previous: { counts, view },
        view: plannerView({ compare: view.compare, ...action.nextView }) };
    default:
      return draft;
  }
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
