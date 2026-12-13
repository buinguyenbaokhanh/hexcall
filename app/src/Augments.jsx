import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Info, Search, X } from "lucide-react";
import { pageLink, usePageQuery } from "./Navigation.jsx";
import { AugmentIcon, ChampionIcon } from "./icons.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { augmentTypes } from "./fit.jsx";
import "./augments.css";

const PAGE_SIZE = 20;
const RARITY = { Silver: "#bbccde", Gold: "#ffcf76", Prismatic: "#96eddf" };
const TYPES = {
  Econ: "#ffd083", Items: "#86bfff", Combat: "#ff9989", Scaling: "#8fe3d2",
  Reroll: "#d3a4ff", Level: "#82e792", Traits: "#f8a0cc",
};
const normalize = (text) => text.toLowerCase().replace(/['’]/g, "").trim();
const readable = (name) => name && !/^(DA_|TFT\d*_)/i.test(name);

// Multiple source IDs can describe the same augment. Group by displayed name,
// retaining distinct effect texts and character-specific versions in details.
function catalogue(augmentMeta, championMeta, traitMeta) {
  const groups = new Map();
  for (const a of Object.values(augmentMeta)) {
    if (!readable(a.name)) continue;
    const key = normalize(a.name);
    const row = groups.get(key) || {
      key, name: a.name, icon: a.icon, rarity: null, effects: new Set(),
      tags: new Set(), champions: new Map(), traits: new Map(), variants: new Map(),
    };
    if (a.rarity && !row.rarity) {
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
      if (!readable(variant?.name) || normalize(variant.name) === key) continue;
      row.variants.set(normalize(variant.name), variant);
    }
    groups.set(key, row);
  }
  return Array.from(groups.values(), (row) => ({
    ...row, effects: [...row.effects].map((text) => text.replace(/([a-z])%/gi, "$1 [unknown]%")),
    tags: [...row.tags],
    search: normalize([row.name, ...row.effects, ...row.tags,
      ...[...row.champions.values(), ...row.traits.values()].map((m) => m.name)].join(" ")),
  }));
}

function AugmentEntry({ row }) {
  const [effect, ...alternates] = row.effects;
  const linked = row.champions.size + row.traits.size + row.variants.size;
  return (
    <details className="aug-entry" style={{ "--rarity": RARITY[row.rarity] }}>
      <summary aria-label={`${row.name}, ${row.rarity || "rarity unavailable"}`}>
        <AugmentIcon src={row.icon} name={row.name} size={42} />
        <span className="aug-name"><strong>{row.name}</strong>
          <small>{row.rarity || "Unrated"}</small>
        </span>
        <span className="aug-preview">{effect || "Effect unavailable"}</span>
        <span className="aug-tags">
          {row.tags.map((tag) => <span key={tag} style={{ color: TYPES[tag] }}>{tag}</span>)}
        </span>
        <ChevronDown size={17} aria-hidden />
      </summary>
      <div className="aug-detail">
        <p>{effect || "No effect description is available for this augment."}</p>
        {alternates.length > 0 && <>
          <h4>Other descriptions in this set</h4>
          {alternates.map((text) => <p key={text}>{text}</p>)}
        </>}
        {linked > 0 && <div className="aug-links">
          {[...row.champions].map(([id, unit]) => (
            <a key={id} href={pageLink("champions", unit.name)}>
              <ChampionIcon src={unit.icon} name={unit.name} size={20} />{unit.name}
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
    <button className="icon-btn" disabled={page === 1} aria-label="Previous page" onClick={() => onChange(page - 1)}>
      <ChevronLeft size={16} />
    </button>
    <select aria-label="Augment page" value={page} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: pages }, (_, i) => <option value={i + 1} key={i}>{i + 1} of {pages}</option>)}
    </select>
    <button className="icon-btn" disabled={page === pages} aria-label="Next page" onClick={() => onChange(page + 1)}>
      <ChevronRight size={16} />
    </button>
  </div>;
}

export default function Augments({ augmentMeta = {}, championMeta = {}, traitMeta = {}, catalogLoading, onRetry }) {
  const [rarity, setRarity] = useState("All");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("rarity");
  const [current, setCurrent] = useState(1);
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
    const term = normalize(query);
    const rank = (r) => !term || r.key === term ? 0 : r.key.startsWith(term) ? 1 : r.key.includes(term) ? 2 : 3;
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

  if (!rows.length) return <div className="comp-empty" role="status">
    {catalogLoading ? "Loading augments…" : <>
      <h3>Augment descriptions are unavailable.</h3>
      {onRetry && <button className="hc-control" onClick={onRetry}>Try again</button>}
    </>}
  </div>;

  return (
    <section className="aug-library" aria-label="Augment catalogue">
      <div className="aug-filters" role="group" aria-label="Filter by rarity">
        {Object.entries(counts).map(([key, count]) => count > 0 && (
          <button key={key} aria-pressed={rarity === key} style={{ "--rarity": RARITY[key] }}
                  onClick={() => { setRarity(key); setCurrent(1); }}>
            {key}<span>{count}</span>
          </button>
        ))}
      </div>
      <div className="aug-tools">
        <div className="comp-search hc-control">
          <Search size={17} aria-hidden />
          <input aria-label="Search augments" placeholder="Search name, effect, champion or trait"
                 value={query} onChange={(e) => { edit(e.target.value); setCurrent(1); }} />
          {query && <button aria-label="Clear search" onClick={() => { edit(""); setCurrent(1); }}><X size={15} /></button>}
        </div>
        <select className="hc-control" aria-label="Filter by type" value={type}
                onChange={(e) => { setType(e.target.value); setCurrent(1); }}>
          <option value="">All types</option>
          {Object.keys(TYPES).map((key) => <option key={key}>{key}</option>)}
        </select>
        <select className="hc-control" aria-label="Sort augments" value={sort}
                onChange={(e) => { setSort(e.target.value); setCurrent(1); }}>
          <option value="rarity">By rarity</option><option value="name">By name</option>
        </select>
      </div>
      <div className="aug-range" ref={start} tabIndex={-1}>
        <p role="status">{filtered.length === 1 ? "1 augment" :
          filtered.length ? `${offset + 1}–${end} of ${filtered.length} augments` : "0 augments"}</p>
        {(query || type || rarity !== "All") && <button onClick={() => { reset(); edit(""); }}>Clear filters</button>}
        <Pagination page={page} pages={pages} onChange={changePage} />
      </div>
      {filtered.length ? (
        <div className="aug-list">
          {filtered.slice(offset, end).map((row) => <AugmentEntry key={row.key} row={row} />)}
        </div>
      ) : <div className="comp-empty">
        <h3>No matching augments</h3>
        <p>Try another name or remove a filter.</p>
        <button className="hc-control" onClick={() => { reset(); edit(""); }}>Show all augments</button>
      </div>}
      <Pagination page={page} pages={pages} onChange={changePage} />
      <div className="aug-help">
        <Info size={15} aria-hidden />
        <p>Types come from the effect text. Unrated means the rarity is unknown.
          Match history omits augment picks. Explore matching comps in <a href="#/advisor">Build Advisor</a> or
          compare item builds in <a href="#/planner">Item Planner</a>.</p>
      </div>
    </section>
  );
}
