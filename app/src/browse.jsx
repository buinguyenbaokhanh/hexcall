import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";

const BrowseContext = createContext(null);
const listings = new Set(["comps", "saved", "items", "champions", "traits", "augments"]);

// Preserve only small UI values. Never keep the rendered tables, popovers,
// remote data or a second copy of the player's inventory alive in the background.
export function useListingState(name, initial) {
  const visit = useContext(BrowseContext);
  const state = useState(visit?.fields.has(name) ? visit.fields.get(name) : initial);
  useLayoutEffect(() => { visit?.fields.set(name, state[0]); }, [visit, name, state[0]]);
  return state;
}

export function useReturning() {
  return !!useContext(BrowseContext)?.restored;
}

export function ListingVisit({ visit, children }) {
  useLayoutEffect(() => {
    window.scrollTo({ top: visit.y, behavior: "instant" });
  }, [visit]);
  return <BrowseContext.Provider value={visit}>{children}</BrowseContext.Provider>;
}

function fresh(page, key) {
  // Restored visits receive a fresh history key, but the same header
  // height must be retained when a short filtered list resumes.
  return { page, key, originKey: key, fields: new Map(), y: 0 };
}

// Hash links (e.g. a champion lookup) start fresh. Back/Forward and the
// permanent navigation can return to a specific list in this browser tab.
export function useBrowseHistory(initialPage, sample) {
  const [visit, setVisit] = useState(() => fresh(initialPage, 0));
  // Build links from the active sample immediately. Clearing the old cache
  // in an effect would leave the rendered links pointing at the previous list.
  const recent = useMemo(() => new Map(), [sample]);
  const pending = useRef();
  const sequence = useRef(0);
  useLayoutEffect(() => {
    const prior = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => { history.scrollRestoration = prior; };
  }, []);
  useLayoutEffect(() => {
    history.replaceState({ ...history.state, hexcallVisit: visit.key }, "");
  }, [visit]);

  const leave = useCallback((next, oldURL) => {
    const previous = oldURL && recent.get(pending.current ?? history.state?.hexcallVisit);
    pending.current = null;
    if (listings.has(visit.page) && oldURL) {
      const query = new URL(oldURL).hash.split("?")[1];
      const q = new URLSearchParams(query).get("q");
      const href = "#/" + visit.page + (q ? "?" + new URLSearchParams({ q }) : "");
      recent.delete(visit.key);
      recent.set(visit.key, { ...visit, href, y: window.scrollY });
      if (recent.size > 32) recent.delete(recent.keys().next().value);
    }
    const saved = previous?.page === next ? previous : null;
    // A new tab switch gets a copy so later edits do not rewrite Back history.
    const key = saved && history.state?.hexcallVisit === saved.key ? saved.key : ++sequence.current;
    setVisit(saved ? { ...saved, key, fields: new Map(saved.fields), restored: true } : fresh(next, key));
  }, [visit, recent]);

  function link(page) {
    const last = [...recent.values()].reverse().find(v => v.page === page);
    return {
      href: page !== visit.page && last ? last.href : "#/" + page,
      onClick(event) {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (page === visit.page) {
          event.preventDefault();
          window.scrollTo({ top: 0, behavior: "instant" });
        } else pending.current = last?.key;
      },
    };
  }
  // Remount on a new lookup, even if the result is in the same list.
  // An Advisor link can change the current recipe without losing the board.
  const mountKey = listings.has(visit.page) ? visit.key : visit.page;
  return { visit, leave, link, mountKey };
}
