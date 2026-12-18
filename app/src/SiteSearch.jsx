import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CornerDownLeft, ListFilter, Search } from "lucide-react";
import { ChampionIcon, ItemIcon, AugmentIcon, carryIdFromSig } from "./icons.jsx";
import { advisorLink, compLink, groups, navigate, pageFor } from "./Navigation.jsx";
import { normalize, searchTerm } from "./compRanking.js";
import { isRecipe } from "./inventory.js";
import "./site-search.css";

const pageTerms = {
  champions: ["units"],
  items: ["item"],
  advisor: ["item planner", "item advisor", "plan items", "recipes", "components"],
  comps: ["comp", "team builds", "comp guides"],
  saved: ["bookmarks", "favorites", "favourites"],
};

function buildSearchIndex(stats, championMeta, augmentMeta, traitMeta, itemMeta, coverage) {
  const results = [];
  const seen = new Set();
  function add(page, label, kind, options = {}) {
    if (!label) return;
    const term = normalize(label);
    // A name search (e.g. both Akali variants) has one destination.
    // Comp variants have separate guides.
    const key = [page, kind, options.sig || (kind === "Augment" ? label : term)].join("|");
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ key, page, label, terms: [term, ...(options.aliases || [])], kind, ...options });
  }
  for (const group of groups) {
    for (const { id, title, navLabel, short } of group.pages) {
      const aliases = [...(pageTerms[id] || [])];
      if (navLabel) aliases.push(normalize(title));
      if (short) aliases.push(normalize(short));
      add(id, navLabel || title, group.label, { isPage: true, aliases });
    }
  }
  add("advisor", "Pivot Assistant", "Build Advisor", { pivot: true, aliases: ["pivot", "transition", "switch comps"] });
  for (const id of new Set([...Object.keys(championMeta), ...Object.keys(stats.champions || {})]))
    add("champions", championMeta[id]?.name || stats.champion_names?.[id] || id, "Unit",
      { icon: championMeta[id]?.icon || stats.champion_icons?.[id], unitId: id });
  for (const id of Object.keys(stats.items || {}))
    add("items", itemMeta[id]?.name || stats.item_names?.[id] || id, "Item",
      { icon: itemMeta[id]?.icon || stats.item_icons?.[id], itemId: id });
  for (const id of Object.keys(stats.traits || {}))
    add("traits", traitMeta[id]?.name || stats.trait_names?.[id] || id, "Trait");
  for (const sig of Object.keys(stats.comps || {})) {
    const carry = carryIdFromSig(sig);
    add("comps", stats.comp_names?.[sig] || sig, "Comp Guide",
      { icon: championMeta[carry]?.icon || stats.champion_icons?.[carry], unitId: carry, sig });
  }
  if (coverage) {
    for (const row of [...coverage.emerging, ...coverage.historical.filter(r => !r.ranked && !r.n)]) {
      add("comps", row.name, row.n ? "Emerging" : coverage.previousLabel + " Guide", {
        icon: championMeta[row.carry]?.icon || stats.champion_icons?.[row.carry],
        unitId: row.carry, sig: row.sig, reference: true,
      });
    }
  }
  for (const entry of Object.values(augmentMeta)) add("augments", entry.name, "Augment", { icon: entry.icon });
  return results;
}

export default function SiteSearch({ patchContext, targetSig, onClose, onOpenComp, stats, championMeta, augmentMeta, traitMeta, itemMeta }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const list = useRef(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const index = useMemo(() => buildSearchIndex(stats, championMeta, augmentMeta, traitMeta, itemMeta, patchContext),
    [stats, championMeta, augmentMeta, traitMeta, itemMeta, patchContext]);
  const term = searchTerm(query);
  const results = useMemo(() => {
    if (!term) return index.filter((r) => r.isPage);
    const words = term.split(" ");
    const rank = (r) => r.terms.includes(term) ? 0 : r.terms.some((s) => s.startsWith(term)) ? 1 : 2;
    const matches = index.filter((r) => r.terms.some((s) => words.every(word => s.includes(word))))
      .sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label)).slice(0, 15);
    // Keep item stats first. An exact recipe (including shortcuts like "JG")
    // can also go straight to the planner without changing the inventory.
    const item = matches.find(r => r.itemId && r.terms.includes(term) && isRecipe(r.itemId, itemMeta[r.itemId]));
    if (item) matches.splice(matches.indexOf(item) + 1, 0, {
      key: "recipe-" + item.itemId, page: "advisor", label: "Plan " + item.label,
      kind: "Build Advisor", recipe: item.itemId,
    });
    return matches;
  }, [term, index, itemMeta]);
  const active = results[cursor] ? cursor : 0;

  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    input.current.focus();
    return () => el.close();
  }, []);

  function choose(result) {
    onClose();
    if (result.pivot) {
      window.location.hash = "#/advisor?mode=pivot";
      return;
    }
    if (result.reference) {
      window.location.href = compLink(result.sig, patchContext.sliceId);
      return;
    }
    if (result.sig) {
      // An exact guide belongs on top of the player's current page.
      onOpenComp({ sig: result.sig, name: result.label });
      return;
    }
    if (result.recipe) window.location.hash = "#/advisor?" + new URLSearchParams({ item: result.recipe });
    else if (result.isPage && result.page === "advisor" && targetSig) window.location.hash = advisorLink(targetSig);
    else navigate(result.page, result.isPage ? undefined : result.label);
  }
  function moveFocus(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (!results.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
      setCursor(next);
      list.current.children[next].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(results[active]);
    }
  }
  return (
    <dialog ref={dialog} className="site-search" aria-label="Search HexCall"
            onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="search-body">
        <div className="search-entry">
          <Search size={19} aria-hidden="true" />
          <input ref={input} type="search" value={query} onKeyDown={moveFocus}
                 aria-controls={listId} aria-autocomplete="list" aria-haspopup="listbox"
                 aria-activedescendant={results.length ? listId + "-" + active : undefined}
                 onChange={(e) => { setQuery(e.target.value); setCursor(0); list.current.scrollTop = 0; }}
                 placeholder="Search HexCall…" aria-label="Search Pages and Game Data" />
          <button className="jump-cancel" aria-label="Close Search" onClick={onClose}>Cancel</button>
        </div>
        <div className="jump-results scroll-thin" ref={list} role="listbox" id={listId}
             aria-label={term ? "Search Results" : "All Pages"}>
          {results.map((r, i) => {
            const { Icon, navLabel, title } = pageFor(r.page);
            const destination = r.isPage || r.sig || r.recipe ? r.kind : navLabel || title;
            const Art = r.kind === "Augment" ? AugmentIcon : r.kind === "Item" ? ItemIcon : ChampionIcon;
            return <button key={r.key} role="option" id={listId + "-" + i} aria-selected={active === i}
                      tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => choose(r)}>
              <span className="search-icon" aria-hidden="true">
                {r.icon ? <Art size={27} plain unitId={r.unitId} src={r.icon} name={r.label} /> : <Icon size={17} />}
              </span>
              <span>{r.label}</span><small>{destination}</small>
              {active === i ? <CornerDownLeft size={14} aria-hidden /> : <ArrowRight size={14} aria-hidden />}
            </button>;
          })}
        </div>
        {results.length === 0 && <p className="jump-empty" role="status">No matches for “{query.trim()}”.</p>}
        <div className="jump-footer">
          {term && <button type="button" onClick={() => choose({ page: "comps", label: query.trim() })}>
            <ListFilter size={15} aria-hidden /> Search Team Comps
          </button>}
          {!!results.length && <span aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> Move <kbd>Enter</kbd> Open</span>}
        </div>
      </div>
    </dialog>
  );
}
