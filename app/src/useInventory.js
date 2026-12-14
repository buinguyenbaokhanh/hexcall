import { useCallback, useEffect, useMemo, useState } from "react";
import { componentIndex, countsOf, inventoryView, restoreInventory } from "./inventory.js";

// If session storage is disabled, keep the draft across page changes in this tab.
const temporary = new Map();
function read(key) {
  if (temporary.has(key)) return temporary.get(key);
  try { return JSON.parse(sessionStorage.getItem(key)); }
  catch { return null; }
}

function start(scope) {
  return { scope, ...restoreInventory(scope, read) };
}

export function useInventory(stats, itemMeta) {
  const scope = stats.tft_set || stats.patch;
  const index = useMemo(() => componentIndex(itemMeta, stats.tft_set, stats.items),
    [itemMeta, stats.tft_set, stats.items]);
  const [draft, setDraft] = useState(() => start(scope));
  if (draft.scope !== scope) setDraft(start(scope));

  useEffect(() => {
    const key = "hexcall:inventory:" + draft.scope;
    // Persist even an empty inventory so a clear cannot revive an old draft.
    try {
      sessionStorage.setItem(key, JSON.stringify(draft));
      temporary.delete(key);
    } catch { temporary.set(key, draft); }
  }, [draft]);

  const view = useMemo(() => inventoryView(draft.counts, index.components, stats, itemMeta),
    [draft.counts, index.components, stats, itemMeta]);
  const change = useCallback(counts => {
    setDraft(current => ({ scope: current.scope, counts, previous: current.counts }));
  }, []);
  const commit = useCallback((have, built) => change({ ...have, ...built }), [change]);
  const replaceItems = useCallback(items => change(countsOf(items)), [change]);
  const undo = useCallback(() => {
    setDraft(current => current.previous
      ? { scope: current.scope, counts: current.previous, previous: null } : current);
  }, []);

  return { ...index, ...view, replaceItems, commit, undo, canUndo: !!draft.previous,
    storageKey: "hexcall:planner:" + scope };
}

export default useInventory;
