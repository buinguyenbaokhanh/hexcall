import { useMemo, useState } from "react";

// Keep bookmarks and hidden comps across list visits even in a private session
// that blocks localStorage. Only signatures are shared, never the ranked data.
export function useCompSet(setNumber, group) {
  const key = `hexcall:${group}:${setNumber}`;
  const initial = useMemo(() => {
    if (!setNumber) return new Set();
    try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); }
    catch { return new Set(); }
  }, [key, setNumber]);
  const [session, setSession] = useState({});
  const { saved, temporary } = session[key] || { saved: initial, temporary: false };
  function toggle(sig) {
    const next = new Set(saved);
    if (next.has(sig)) next.delete(sig);
    else next.add(sig);
    let failed = false;
    try {
      if (next.size) localStorage.setItem(key, JSON.stringify([...next]));
      else localStorage.removeItem(key);
    } catch { failed = true; }
    setSession(prev => ({ ...prev, [key]: { saved: next, temporary: failed } }));
  }
  return { saved, toggle, temporary };
}
