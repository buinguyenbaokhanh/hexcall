import ActionButton from "./ActionButton.jsx";
import { useListingState } from "./browse.jsx";
import React, { useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Info, RefreshCw, Search, X, Zap } from "lucide-react";
import { pageFor, pageLink, usePageQuery } from "./Navigation.jsx";
import { AugmentIcon, ChampionIcon } from "./icons.jsx";
import { EntryHover, Pairings } from "./Pairings.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { augmentTypes } from "./fit.jsx";
import "./augments.css";

const PAGE_SIZE = 20;
const RARITY = { Silver: "#bbccde", Gold: "#ffcf76", Prismatic: "#96eddf" };
const TYPES = {
  Econ: "#ffd083", Items: "#86bfff", Combat: "#ff9989", Scaling: "#8fe3d2",
  Reroll: "#d3a4ff", Level: "#82e792", Traits: "#f8a0cc",
};
import { normalize, searchTerm } from "./compRanking.js";
const readable = (name) => name && !/^(DA_|TFT\d*_)/i.test(name);

// Multiple source IDs can describe the same augment. Group by displayed name,
// retaining distinct effect texts and character-specific versions in details.
function catalogue(augmentMeta, championMeta, traitMeta) {
  const groups = new Map();
  for (const [key, a] of Object.entries(augmentMeta)) {
    if (!readable(a?.name)) continue;
    // Use the exact name for identity and a separate folded name for search.
    const row = groups.get(a.name) || {
      id: key, term: normalize(a.name), name: a.name, icon: a.icon, rarity: null, effects: new Set(),
      tags: new Set(), champions: new Map(), traits: new Map(), variants: new Map(),
    };
    if (a.rarity && !row.rarity) {
      row.id = key;
      row.rarity = a.rarity;
      row.icon = a.icon || row.icon;
    }
    if (a.description) row.effects.add(a.description);
    for (const tag of augmentTypes(a)) row.tags.add(tag);
    for (const id of a.refs?.champions || []) {
      const unit = championMeta[id];
      if (readable(unit?.name)) row.champions.set(id, unit);
    }
    for (const id of a.refs?.traits || a.traits || []) {
      row.tags.add("Traits");
      const trait = traitMeta[id];
      if (readable(trait?.name)) row.traits.set(id, trait);
    }
    for (const id of a.variants || []) {
      const variant = augmentMeta[id];
      if (!readable(variant?.name) || variant.name === a.name) continue;
      row.variants.set(variant.name, variant);
    }
    groups.set(a.name, row);
  }
  return Array.from(groups.values(), (row) => ({
    ...row, effects: [...row.effects].map((text) => text.replace(/([a-z])%/gi, "$1 [unknown]%")),
    tags: [...row.tags],
    search: normalize([row.name, ...row.effects, ...row.tags,
      ...[...row.champions.values(), ...row.traits.values()].map((m) => m.name)].join(" ")),
  }));
}

function AugmentEntry({ row, hasRarity }) {
  const [effect, ...alternates] = row.effects;
  const [expanded, setExpanded] = useState(false);
  const linked = row.champions.size + row.traits.size + row.variants.size;
  return (
    <details className="aug-entry" onToggle={e => setExpanded(e.currentTarget.open)} style={{ "--rarity": RARITY[row.rarity] }}>
      <EntryHover as="summary" kind="augments" name={row.name} id={row.id} tap={false} aria-label={hasRarity ? `${row.name}, ${row.rarity || "Rarity Unavailable"}` : row.name}>
        <AugmentIcon plain src={row.icon} name={row.name} size={42} />
        <span className="aug-name"><strong>{row.name}</strong>
          {hasRarity && <small>{row.rarity || "Unrated"}</small>}
        </span>
        <span className="aug-preview">{effect || "Effect Unavailable"}</span>
        <span className="aug-tags">
          {row.tags.map((tag) => <span key={tag} style={{ color: TYPES[tag] }}>{tag}</span>)}
        </span>
        <ChevronDown size={17} aria-hidden />
      </EntryHover>
      <div className="aug-detail">
        <p>{effect || "No effect description is available for this augment."}</p>
        {alternates.length > 0 && <>
          <h4>Other Descriptions in This Set</h4>
          {alternates.map((text) => <p key={text}>{text}</p>)}
        </>}
        {expanded && <Pairings kind="augments" id={row.id} />}
        {linked > 0 && <div className="aug-links">
          {[...row.champions].map(([id, unit]) => (
            <a key={id} href={pageLink("champions", unit.name)}>
              <ChampionIcon unitId={id} src={unit.icon} name={unit.name} size={20} />{unit.name}
            </a>
          ))}
          {[...row.traits].map(([id, trait]) => (
            <a key={id} href={pageLink("traits", trait.name)}>
              <TraitBadge name={trait.name} meta={trait} size={17} />
            </a>
          ))}
          {[...row.variants].map(([key, variant]) => (
            <a key={key} href={pageLink("augments", variant.name)}>
              <AugmentIcon src={variant.icon} name={variant.name} size={17} />{variant.name}
            </a>
          ))}
        </div>}
      </div>
    </details>
  );
}

function Pagination({ page, pages, onChange }) {
  if (pages <= 1) return null;
  return <div className="aug-pages">
    <ActionButton className="icon-btn" disabled={page === 1} aria-label="Previous Page" onClick={() => onChange(page - 1)}>
      <ChevronLeft size={16} />
    </ActionButton>
    <select aria-label="Augment Page" value={page} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: pages }, (_, i) => <option value={i + 1} key={i}>{i + 1} of {pages}</option>)}
    </select>
    <ActionButton className="icon-btn" disabled={page === pages} aria-label="Next Page" onClick={() => onChange(page + 1)}>
      <ChevronRight size={16} />
    </ActionButton>
  </div>;
}

function CatalogueStatus({ loading, onRetry }) {
  return (
    <section className="aug-library" aria-label="Augment Catalogue">
      <div className="aug-availability">
        <div className="aug-status">
          <Zap size={22} aria-hidden />
          <div role="status">
            <h2>{loading ? "Loading Augments…" : "Augment Catalogue Unavailable"}</h2>
            <p>Ranked matches don’t include augment picks. You can still explore the builds players used.</p>
          </div>
          {onRetry && <button className="hc-control" disabled={loading} onClick={onRetry}>
            <RefreshCw size={14} aria-hidden /> Try Again
          </button>}
        </div>
        <nav aria-label="Related Tools">
          {[
            ["advisor", "Match Items, Carries and Traits"],
            ["comps", "Compare Ranked Boards"],
          ].map(([id, detail]) => {
            const { Icon, title } = pageFor(id);
            return (
              <a href={pageLink(id)} key={id}>
                <Icon size={18} aria-hidden />
                <span><strong>{title}</strong><small>{detail}</small></span>
                <ArrowUpRight size={15} aria-hidden />
              </a>
            );
          })}
        </nav>
      </div>
    </section>
  );
}

export default function Augments({ augmentMeta = {}, championMeta = {}, traitMeta = {}, catalogLoading, onRetry }) {
  const [rarity, setRarity] = useListingState("rarity", "All");
  const [type, setType] = useListingState("type", "");
  const [sort, setSort] = useListingState("sort", "rarity");
  const [current, setCurrent] = useListingState("current", 1);
  const start = useRef(null);
  function reset() {
    setRarity("All");
    setType("");
    setCurrent(1);
  }
  const [query, edit] = usePageQuery("augments", reset);
  const rows = useMemo(() => catalogue(augmentMeta, championMeta, traitMeta),
    [augmentMeta, championMeta, traitMeta]);
  const counts = useMemo(() => {
    const totals = { All: rows.length, Silver: 0, Gold: 0, Prismatic: 0, Unrated: 0 };
    for (const row of rows) totals[row.rarity || "Unrated"]++;
    return totals;
  }, [rows]);
  const filtered = useMemo(() => {
    const term = searchTerm(query);
    const rank = (r) => !term || r.term === term ? 0 : r.term.startsWith(term) ? 1 : r.term.includes(term) ? 2 : 3;
    const tiers = Object.keys(counts);
    const tier = (r) => sort === "name" ? 0 : tiers.indexOf(r.rarity || "Unrated");
    return rows.filter((r) => (rarity === "All" || (r.rarity || "Unrated") === rarity)
      && (!type || r.tags.includes(type)) && r.search.includes(term))
      .sort((a, b) => rank(a) - rank(b) || tier(a) - tier(b) || a.name.localeCompare(b.name));
  }, [rows, query, rarity, type, sort, counts]);
  const pages = Math.ceil(filtered.length / PAGE_SIZE);
  const page = Math.min(current, pages);
  const offset = (page - 1) * PAGE_SIZE;
  const end = Math.min(offset + PAGE_SIZE, filtered.length);
  function changePage(next) {
    setCurrent(next);
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: "start" });
  }

  if (!rows.length) return <CatalogueStatus loading={catalogLoading} onRetry={onRetry} />;

  const hasRarity = counts.Unrated < rows.length;
  const types = Object.keys(TYPES).filter((tag) => rows.some((r) => r.tags.includes(tag)));
  return (
    <section className="aug-library" aria-label="Augment Catalogue">
      {hasRarity && <div className="aug-filters" role="group" aria-label="Filter by Rarity">
        {Object.entries(counts).map(([key, count]) => count > 0 && (
          <button key={key} aria-pressed={rarity === key} style={{ "--rarity": RARITY[key] }}
                  onClick={() => { setRarity(key); setCurrent(1); }}>
            {key}<span>{count}</span>
          </button>
        ))}
      </div>}
      <div className="aug-tools">
        <div className="comp-search hc-control">
          <Search size={17} aria-hidden />
          <input aria-label="Search Augments" placeholder="Search Name, Effect, Champion or Trait"
                 value={query} onChange={(e) => { edit(e.target.value); setCurrent(1); }} />
          {query && <button aria-label="Clear Search" onClick={() => { edit(""); setCurrent(1); }}><X size={15} /></button>}
        </div>
        {types.length > 0 && <select className="hc-control" aria-label="Filter by Type" value={type}
                onChange={(e) => { setType(e.target.value); setCurrent(1); }}>
          <option value="">All Types</option>
          {types.map((key) => <option key={key}>{key}</option>)}
        </select>}
        {hasRarity && <select className="hc-control" aria-label="Sort Augments" value={sort}
                onChange={(e) => { setSort(e.target.value); setCurrent(1); }}>
          <option value="rarity">By Rarity</option><option value="name">By Name</option>
        </select>}
      </div>
      <div className="aug-range" ref={start} tabIndex={-1}>
        <p role="status">{filtered.length === 1 ? "1 Augment" :
          filtered.length ? `${offset + 1}–${end} of ${filtered.length} Augments` : "0 Augments"}</p>
        {(query || type || rarity !== "All") && <button onClick={() => { reset(); edit(""); }}>Clear Filters</button>}
        <Pagination page={page} pages={pages} onChange={changePage} />
      </div>
      {filtered.length ? (
        <div className="aug-list">
          {filtered.slice(offset, end).map((row) => <AugmentEntry key={row.name} row={row} hasRarity={hasRarity} />)}
        </div>
      ) : <div className="comp-empty">
        <h3>No Matching Augments</h3>
        <p>Try another name or remove a filter.</p>
        <button className="hc-control" onClick={() => { reset(); edit(""); }}>Show All Augments</button>
      </div>}
      <Pagination page={page} pages={pages} onChange={changePage} />
      <div className="aug-help">
        <Info size={15} aria-hidden />
        <p>Types come from the effect text. {!hasRarity ? "Rarity is unavailable for this catalogue."
          : counts.Unrated > 0 && "Unrated means the rarity is unknown."}
          {" "}Match history omits augment picks. Compare recipes and matching comps in <a href="#/advisor">Build Advisor</a>.</p>
      </div>
    </section>
  );
}
