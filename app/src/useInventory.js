import { useCallback, useEffect, useMemo, useReducer } from "react";
import { componentIndex, inventoryReducer, inventoryView, restoreInventory } from "./inventory.js";

// If session storage is disabled, keep the draft across page changes in this tab.
const temporary = new Map();
function read(key) {
  if (temporary.has(key)) return temporary.get(key);
  try { return JSON.parse(sessionStorage.getItem(key)); }
  catch { return null; }
}

function start(scope) {
  return { scope, ...restoreInventory(scope, scope ? read : () => null) };
}

export function useInventory(stats, itemMeta) {
  const scope = stats?.tft_set || stats?.patch;
  const index = useMemo(() => componentIndex(itemMeta, stats?.tft_set, stats?.items),
    [itemMeta, stats?.tft_set, stats?.items]);
  const [draft, dispatch] = useReducer(inventoryReducer, scope, start);
  if (draft.scope !== scope) dispatch({ type: "restore", draft: start(scope) });

  useEffect(() => {
    if (!draft.scope) return;
    const key = "hexcall:inventory:" + draft.scope;
    // Persist even an empty inventory so a clear cannot revive an old draft.
    try {
      sessionStorage.setItem(key, JSON.stringify(draft));
      temporary.delete(key);
    } catch { temporary.set(key, draft); }
  }, [draft]);

  const inventory = useMemo(() => inventoryView(draft.counts, index.components, stats, itemMeta),
    [draft.counts, index.components, stats, itemMeta]);
  const setView = useCallback(next => dispatch({ type: "view", next }), []);
  const commit = useCallback((have, built, nextView) => dispatch({ type: "commit", have, built, nextView }), []);
  const replaceItems = useCallback((items, reset = false) => dispatch({ type: "replaceItems", items, reset }), []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);

  return { ...index, ...inventory, view: draft.view, setView, replaceItems, commit, undo, canUndo: !!draft.previous,
    previousCounts: draft.previous?.counts, storageKey: "hexcall:planner:" + scope };
}

export default useInventory;
