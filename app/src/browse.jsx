import React, { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";

const BrowseContext = createContext(null);
const listings = new Set(["comps", "items", "champions", "traits", "augments"]);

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
  return { page, key, fields: new Map(), y: 0 };
}

// Hash links (e.g. a champion lookup) start fresh. Back/Forward and the
// permanent navigation can return to a specific list in this browser tab.
export function useBrowseHistory(initialPage, sample) {
  const [visit, setVisit] = useState(() => fresh(initialPage, 0));
  const recent = useRef(new Map());
  const pending = useRef();
  const sequence = useRef(0);
  const scope = useRef(sample);
  useLayoutEffect(() => {
    if (scope.current !== sample) {
      recent.current.clear();
      scope.current = sample;
    }
  }, [sample]);
  useLayoutEffect(() => {
    const prior = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => { history.scrollRestoration = prior; };
  }, []);
  useLayoutEffect(() => {
    history.replaceState({ ...history.state, hexcallVisit: visit.key }, "");
  }, [visit]);

  const leave = useCallback((next, oldURL) => {
    const cache = recent.current;
    const previous = pending.current || (oldURL && cache.get(history.state?.hexcallVisit));
    pending.current = null;
    if (listings.has(visit.page) && oldURL) {
      const query = new URL(oldURL).hash.split("?")[1];
      const q = new URLSearchParams(query).get("q");
      const href = "#/" + visit.page + (q ? "?" + new URLSearchParams({ q }) : "");
      cache.delete(visit.key);
      cache.set(visit.key, { ...visit, href, y: window.scrollY });
      if (cache.size > 32) cache.delete(cache.keys().next().value);
    }
    const saved = previous?.page === next ? previous : null;
    // A new tab switch gets a copy so later edits do not rewrite Back history.
    const key = saved && history.state?.hexcallVisit === saved.key ? saved.key : ++sequence.current;
    setVisit(saved ? { ...saved, key, fields: new Map(saved.fields), restored: true } : fresh(next, key));
  }, [visit]);

  function link(page) {
    const last = [...recent.current.values()].reverse().find(v => v.page === page);
    return {
      href: page !== visit.page && last ? last.href : "#/" + page,
      onClick(event) {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (page === visit.page) {
          event.preventDefault();
          window.scrollTo({ top: 0, behavior: "instant" });
        } else pending.current = last;
      },
    };
  }
  // Remount on a new lookup, even if the result is in the same list.
  // An Advisor link can change the current recipe without losing the board.
  const mountKey = listings.has(visit.page) ? visit.key : visit.page;
  return { visit, leave, link, mountKey };
}
