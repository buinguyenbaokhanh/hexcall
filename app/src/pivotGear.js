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

// Keep assignments on retained units. A sold holder can release an item,
// while an unassigned copy only has a suggested destination.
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
  const allocation = allocate({ ...comp, board }, items, keep, itemMeta);
  const moves = allocation.moves.map((move, i) => ({ ...move, key: copies[i].key }));
  const transfers = [], unmatched = [];
  for (const { id, to } of moves) {
    if (to) transfers.push({ id, holderId: to.id });
    else unmatched.push(id);
  }
  return { moves, transfers, unmatched };
}
