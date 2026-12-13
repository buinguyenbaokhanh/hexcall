import React, { createContext, useContext, useMemo } from "react";
import { Hexagon, Sparkles, Swords } from "lucide-react";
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

export function Pairings({ kind, id }) {
  const data = useContext(Data);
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
    if (rows.length) (measured ? ranked : suggested).push(
      <span className="pair-group" key={type}>
        <span className="pair-label"><Icon size={13} aria-hidden />{title}</span>
        <span className="pair-rows">{rows}</span>
      </span>
    );
  }
  return <>
    {!!ranked.length && <span className="pair-block pair-ranked">
      <span className="pair-heading"><strong>Frequently Paired</strong><span>Boards</span><span>Win Rate</span></span>
      {ranked}
      <span className="pair-note">Win rate is the share of boards with both that placed first. Items can be on different champions.</span>
    </span>}
    {!!suggested.length && <span className="pair-block pair-ideas" data-single={kind !== "augments"}>
      <strong>{kind === "augments" ? "Suggested Pairings" : "Suggested Augments"}</strong>
      {suggested}
      <span className="pair-note">Based on effects and team builds. Ranked matches omit augment picks.</span>
    </span>}
    {!suggested.length && !ranked.length && kind === "augments" &&
      <span className="pair-note">{noPicks ? "No clear matches for this effect. Ranked games don’t report augment picks."
        : "No pair reached 25 shared boards in this sample."}</span>}
  </>;
}

function Preview({ kind, id, name, src, meta, children }) {
  const data = useContext(Data);
  const key = id || data?.lookup[kind](name, src || meta?.icon);
  const entry = meta || data?.meta[kind][key];
  const row = data?.stats[kind]?.[key];
  const results = Array.isArray(row) ? row : row ? [row] : [];
  const total = results.reduce((sum, r) => sum + (r.n || 0), 0);
  const win = total > 0 && results.every(r => Number.isFinite(r.win_rate))
    ? results.reduce((sum, r) => sum + r.n * r.win_rate, 0) / total : null;
  return <>
    <span className="pair-title">
      <Art src={entry?.icon || src} kind={kind} />
      <span><strong>{entry?.name || name}</strong>
        {total > 0 && <small>{number(total)} Boards{kind === "traits" ? " · All Active Levels" : ""}</small>}
        {kind === "augments" && entry?.rarity && <small>{entry.rarity} Augment</small>}
      </span>
      {win != null && <span className="pair-win"><b>{percent(win)}</b><small>Win Rate</small></span>}
    </span>
    {children || (entry?.description && <span className="pair-effect">{entry.description}</span>)}
    <Pairings kind={kind} id={key} />
  </>;
}

export function EntryHover({ kind, id, name, src, meta, detail, ...props }) {
  return <HoverCard {...props}
    card={<Preview {...{ kind, id, name, src, meta }}>{detail}</Preview>} />;
}
