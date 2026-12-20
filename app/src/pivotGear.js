import { lineup } from "./boardAdvice.js";
import { isRecipe } from "./inventory.js";
import { transfers as allocate } from "./itemFlex.js";

// The published catalogue is shared across every candidate in this comparison.
// Recognise standard components even while the recipe catalogue is loading.
const ingredients = new WeakMap();
const standardPart = /^(?:DA_Component_|TFT_Item_(?:BFSword|RecurveBow|NeedlesslyLargeRod|TearOfTheGoddess|ChainVest|NegatronCloak|GiantsBelt|SparringGloves|Spatula|FryingPan)$)/;
function partsOf(meta) {
  if (ingredients.has(meta)) return ingredients.get(meta);
  const parts = new Set();
  for (const [id, item] of Object.entries(meta)) {
    if (isRecipe(id, item)) for (const part of item.recipe) parts.add(part.id);
  }
  ingredients.set(meta, parts);
  return parts;
}

export function pivotCopies(game, itemMeta = {}) {
  const copies = [], counts = new Map();
  const parts = partsOf(itemMeta);
  for (const id of game.items || []) {
    if (!id || standardPart.test(id) || parts.has(id) || itemMeta[id]?.component) continue;
    const index = counts.get(id) || 0;
    copies.push({ id, key: id + ":" + index });
    counts.set(id, index + 1);
  }
  return copies;
}

export function unique(meta) {
  return meta?.unique || /\[unique\b|only (?:one|1) per champion/i.test(meta?.description);
}

const MAX_REMOVAL_TRIALS = 64;

// A remover strips one champion, not one item. Reallocate the entire loadout
// together so a freed slot or a full-slot item is accounted for in every trial.
function allocateGear(comp, items, keep, itemMeta, removers) {
  const budget = typeof removers === "string" && /^\d+$/.test(removers) ? Number(removers) : removers;
  let best = allocate(comp, items, keep, itemMeta), removeFrom = [];
  const possible = items.length - best.moves.filter(m => m.kind === "missing").length;
  if (!Number.isSafeInteger(budget) || budget <= 0 || best.matched === possible) return { ...best, removeFrom };

  const equipped = keep.filter(id => items.some(item => item.holder?.id === id));
  // Try small sets first. Two removers can unlock a swap even when stripping
  // either champion alone leaves the other full. Bound work on large drafts.
  let trials = 0;
  function trySet(start, freed, remaining) {
    if (remaining) {
      for (let i = start; i <= equipped.length - remaining && trials < MAX_REMOVAL_TRIALS; i++)
        trySet(i + 1, [...freed, equipped[i]], remaining - 1);
      return;
    }
    trials++;
    const candidate = allocate(comp, items, keep.filter(id => !freed.includes(id)), itemMeta);
    // Save scarce removers when the same number of items already has a home.
    if (candidate.matched > best.matched || (candidate.matched === best.matched
      && freed.length === removeFrom.length && candidate.fit > best.fit)) {
      best = candidate;
      removeFrom = freed;
    }
  }
  const limit = Math.min(budget, equipped.length);
  for (let n = 1; n <= limit && best.matched < possible && trials < MAX_REMOVAL_TRIALS; n++) {
    trySet(0, [], n);
  }
  return { ...best, removeFrom };
}

// A sold holder releases items for free. Kept holders stay fixed unless a
// confirmed remover gains coverage. Unassigned copies can be equipped directly.
export function pivotGear(comp, game, itemMeta = {}, currentHolders = {}) {
  const owned = new Set(game.owned);
  const keep = lineup(comp).filter(id => owned.has(id));
  const copies = pivotCopies(game, itemMeta);
  const items = copies.map(({ id, key }) => {
    const holder = currentHolders[key];
    return { id, holder: owned.has(holder) ? { id: holder } : null };
  });

  // A repeated item in a sampled build is evidence for stacking, unless
  // the catalogue explicitly restricts that item to one per champion.
  const board = comp.board?.map(unit => ({
    ...unit,
    items: unit.items?.filter((id, i, ids) => ids.indexOf(id) === i || !unique(itemMeta[id])),
  }));
  const allocation = allocateGear({ ...comp, board }, items, keep, itemMeta, game.removers);
  const { removeFrom } = allocation;
  const moves = allocation.moves.map((move, i) => {
    const result = { ...move, key: copies[i].key };
    if (removeFrom.includes(move.from?.id)) {
      result.remover = true;
      if (move.to?.id === move.from.id) result.kind = "stay"; // Re-equip after stripping.
    }
    return result;
  });
  const transfers = [], unmatched = [];
  for (const { id, to } of moves) {
    if (to) transfers.push({ id, holderId: to.id });
    else unmatched.push(id);
  }
  return { moves, transfers, unmatched, removeFrom };
}
