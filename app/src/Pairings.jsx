import React, { createContext, useContext, useMemo, useState } from "react";
import { ChevronDown, Hexagon, Sparkles, Swords } from "lucide-react";
import { HoverCard } from "./HoverCard.jsx";
import { fitScore } from "./fit.jsx";
import { augmentMatches } from "./augmentMatches.js";
import "./pairings.css";

const Data = createContext(null);
const categories = {
  items: { title: "Items", Icon: Swords },
  traits: { title: "Traits", Icon: Hexagon },
  augments: { title: "Augments", Icon: Sparkles },
};
const number = n => n.toLocaleString("en-US");
const percent = n => (100 * n).toFixed(1) + "%";
const readable = name => !!name && !/^(DA_|TFT\d*_)/i.test(name);

// Some surfaces have only a display name, and trait metadata includes name
// aliases. Prefer the ranked ID over an alias or an older catalogue variant.
function indexSample(stats, catalogs) {
  const meta = { items: catalogs.itemMeta, traits: catalogs.traitMeta, augments: catalogs.augmentMeta };
  const lookup = {};
  for (const kind of Object.keys(meta)) {
    const names = new Map(), icons = new Map();
    const add = id => {
      const m = meta[kind][id];
      const label = m?.name || stats[kind.slice(0, -1) + "_names"]?.[id];
      if (label) names.set(label, id);
      if (m?.icon) icons.set(m.icon, id);
    };
    for (const id of Object.keys(meta[kind])) if (id !== meta[kind][id]?.name) add(id);
    for (const id of Object.keys(stats[kind] || {})) add(id);
    lookup[kind] = (name, icon) => names.get(name) || icons.get(icon);
  }
  let matches;
  return {
    stats, meta, lookup,
    suggest(kind, id) {
      matches ||= augmentMatches(stats, { ...catalogs, fitScore });
      return matches(kind, id);
    },
  };
}

export function PairingProvider({ children, stats, itemMeta, traitMeta, championMeta, augmentMeta }) {
  const value = useMemo(() => stats && indexSample(stats, { itemMeta, traitMeta, championMeta, augmentMeta }),
    [stats, itemMeta, traitMeta, championMeta, augmentMeta]);
  return <Data.Provider value={value}>{children}</Data.Provider>;
}

function Art({ src, kind }) {
  const { Icon } = categories[kind];
  return <span className="pair-art" data-kind={kind}>
    <Icon aria-hidden size={14} />
    {src && <img key={src} src={src} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
  </span>;
}

function entity(data, kind, id) {
  const m = data.meta[kind]?.[id];
  const type = kind.slice(0, -1);
  return {
    name: m?.name || data.stats[type + "_names"]?.[id],
    icon: m?.icon || data.stats[type + "_icons"]?.[id],
  };
}

function pairGroups(data, kind, id) {
  if (!id || !data) return null;
  const { stats } = data;
  const observed = stats.pairings?.[kind]?.[id] || {};
  // A missing augment pick is unknown, never a zero-win observation.
  const noPicks = !Object.keys(stats.augments || {}).length && !observed.augments?.length;
  const ideas = noPicks ? data.suggest(kind, id) : {};
  const ranked = [], suggested = [];
  for (const [type, { title, Icon }] of Object.entries(categories)) {
    const names = new Set(kind === type ? [entity(data, kind, id).name] : []);
    const rows = [];
    const measured = observed[type]?.length;
    const candidates = measured ? observed[type] : (ideas[type] || []).map(id => ({ id }));
    for (const row of candidates) {
      const partner = entity(data, type, row.id);
      if (!readable(partner.name) || names.has(partner.name)) continue;
      names.add(partner.name);
      rows.push(<span className="pair-row" key={row.id}>
        <Art kind={type} src={partner.icon} />
        <span>{partner.name}</span>
        {measured && <>
          <span className="pair-count">{number(row.n)}</span>
          <b>{Number.isFinite(row.win_rate) ? percent(row.win_rate) : "—"}</b>
        </>}
      </span>);
    }
    if (rows.length) (measured ? ranked : suggested).push({ type, title, Icon, rows });
  }
  return { ranked, suggested, noPicks };
}

function PairList({ kind, groups, brief = false }) {
  if (!groups) return null;
  const { ranked, suggested, noPicks } = groups;
  const renderGroup = ({ type, title, Icon, rows }) => (
    <span className="pair-group" key={type}>
      <span className="pair-label"><Icon size={13} aria-hidden />{title}</span>
      <span className="pair-rows">{brief ? rows[0] : rows}</span>
    </span>
  );
  return <>
    {!!ranked.length && <span className="pair-block pair-ranked">
      <span className="pair-heading"><strong>Frequently Paired</strong><span>Boards</span><span>Win Rate</span></span>
      {ranked.map(renderGroup)}
      {!brief && <span className="pair-note">Win rate shows how often final boards with both took first across all comps. Items can be on different champions.</span>}
    </span>}
    {!!suggested.length && <span className="pair-block pair-ideas" data-single={kind !== "augments"}>
      <strong>{kind === "augments" ? "Suggested Pairings" : "Suggested Augments"}</strong>
      {suggested.map(renderGroup)}
      {!brief && <span className="pair-note">Based on effects and team builds. Ranked matches omit augment picks.</span>}
    </span>}
    {!suggested.length && !ranked.length && kind === "augments" &&
      <span className="pair-note">{noPicks ? "No clear matches for this effect. Ranked games don’t report augment picks."
        : "No pair reached 25 shared boards in this sample."}</span>}
  </>;
}

export function Pairings({ kind, id }) {
  const data = useContext(Data);
  return <PairList kind={kind} groups={pairGroups(data, kind, id)} />;
}

function Preview({ kind, id, name, src, meta, children, tipId }) {
  const [expanded, setExpanded] = useState(false);
  const data = useContext(Data);
  const key = id || data?.lookup[kind](name, src || meta?.icon);
  const entry = meta || data?.meta[kind][key];
  const row = data?.stats[kind]?.[key];
  const results = Array.isArray(row) ? row : row ? [row] : [];
  const total = results.reduce((sum, r) => sum + (r.n || 0), 0);
  const win = total > 0 && results.every(r => Number.isFinite(r.win_rate))
    ? results.reduce((sum, r) => sum + r.n * r.win_rate, 0) / total : null;
  const groups = pairGroups(data, kind, key);
  const available = groups && [...groups.ranked, ...groups.suggested];
  // Show one entry from each category first. A measured pair and a
  // suggested pairing must never share a win rate or a table heading.
  const more = available?.reduce((sum, group) => sum + group.rows.length - 1, 0);
  return <>
    <span role="tooltip" id={tipId} data-brief={!expanded}>
      <span className="pair-title">
        <Art src={entry?.icon || src} kind={kind} />
        <span><strong>{entry?.name || name}</strong>
          {total > 0 && <small><span className="pair-scope">All Comps</span> · {number(total)} Ranked Boards</small>}
          {total > 0 && kind === "traits" && <small>Reported active levels combined</small>}
          {kind === "augments" && entry?.rarity && <small>{entry.rarity} Augment</small>}
        </span>
        {win != null && <span className="pair-win"><b>{percent(win)}</b><small>Win Rate</small></span>}
      </span>
      {children || (entry?.description && <span className="pair-effect">{entry.description}</span>)}
      <PairList kind={kind} groups={groups} brief={!expanded} />
    </span>
    {!!available?.length && <button className="pair-toggle" type="button" aria-expanded={expanded}
      aria-controls={tipId} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Show Summary" : more ? "Show " + more + " More Pairing" + (more === 1 ? "" : "s") : "Pairing Details"}
      <ChevronDown size={15} aria-hidden />
    </button>}
  </>;
}

export function EntryHover({ kind, id, name, src, meta, detail, ...props }) {
  return <HoverCard {...props}
    card={tipId => <Preview {...{ kind, id, name, src, meta, tipId }}>{detail}</Preview>} />;
}
