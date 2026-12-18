import React, { useState } from "react";
import { ArrowUpRight, Bookmark, ChevronDown, History, Search, Sprout } from "lucide-react";
import Dialog from "./Dialog.jsx";
import { compLink } from "./Navigation.jsx";
import { sampleLabel } from "./feed.js";
import { matchesSearch } from "./compRanking.js";
import { buildUnlocks } from "./boardAdvice.js";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { TeamCodeButton } from "./TeamCodeButton.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { ChampionIcon, ItemButton } from "./icons.jsx";
import { EARLY_BOARDS, otherSamples, patchRow } from "./patchCoverage.js";
import { CoverageButton } from "./RankingStats.jsx";
import "./patch-coverage.css";

function SampleLinks({ sig, context }) {
  const { stats, manifest, sliceId } = context;
  const samples = otherSamples(manifest, sig, sliceId);
  if (!samples.length) return null;
  return <div className="pc-links">
    <span>Ranked on {stats.patch_label || stats.patch}</span>
    {samples.map(s => <a key={s.id} href={compLink(sig, s.id)}>
      {sampleLabel(s.label)} <ArrowUpRight size={14} aria-hidden />
    </a>)}
  </div>;
}

export function FallbackNotice({ context, requested, sig }) {
  const { manifest, sliceId, stats } = context;
  const label = id => sampleLabel(manifest.slices.find(s => s.id === id)?.label);
  const [region, rank] = requested.split("-");
  const short = { global: "All Regions", na1: "NA", euw1: "EUW", sg2: "SG", kr: "KR",
    jp1: "JP", vn2: "VN", br1: "BR", tw2: "TW", eun1: "EUNE" }[region];
  const original = label(requested) || (typeof short === "string" && ["all", "apex"].includes(rank)
    ? short + (rank === "all" ? " (All Ranks)" : " (Challenger + GM)") : "The shared sample");
  return <div className="pc-fallback" role="status">
    <div><strong>{label(sliceId)} · Patch {stats.patch_label || stats.patch}</strong>
      <p>{original} has no ranked guide for this comp yet.</p>
    </div>
    <SampleLinks {...{ context, sig }} />
  </div>;
}

function ArchiveBoard({ row, context }) {
  const { stats, archive, championMeta, itemMeta, sliceId } = context;
  const { guide, sig, ranked } = row;
  const units = [...guide.units].sort((a,b) => Number(b.id === guide.carry) - Number(a.id === guide.carry));
  const rules = buildUnlocks({ lineup_ids: units.map(u => u.id), profile: { carry: guide.carry } });
  return <div className="pc-board">
    <div className="pc-board-title">
      <strong>Historical Guide · Patch {archive.patch_label || archive.patch}</strong>
      {guide.code && <TeamCodeButton code={guide.code} compact />}
    </div>
    <p>Level {guide.level} · {sampleLabel(guide.sample)} · {guide.n.toLocaleString("en-US")} boards</p>
    <BuildUnlocks rules={rules} />
    <div className="pc-roster">
      {units.map(u => <div key={u.id} data-carry={u.id === guide.carry}>
        <ChampionButton unitId={u.id} name={u.name} className="pc-unit">
          <ChampionIcon name={u.name} src={championMeta[u.id]?.icon || stats.champion_icons?.[u.id]} size={37} />
          <span>{u.name}{u.id === guide.carry && <small>Carry</small>}</span>
        </ChampionButton>
        <div>{u.items.map((id, i) => <ItemButton key={i} itemId={id} size={25}
          meta={itemMeta[id]} name={itemMeta[id]?.name || stats.item_names?.[id] || id}
          src={itemMeta[id]?.icon || stats.item_icons?.[id]} />)}</div>
      </div>)}
    </div>
    <p>Previous lineup and popular item choices. Champion and item tooltips use the current patch.</p>
    {ranked && <a className="pc-live" href={compLink(sig, sliceId)}>View Patch {stats.patch_label || stats.patch} Guide <ArrowUpRight size={14} /></a>}
  </div>;
}

function WatchRow({ row, context, single = false }) {
  const { archive, bookmarks, stats, championMeta } = context;
  const { sig, name, n, floor, guide, ranked, carry } = row;
  const [expanded, setExpanded] = useState(single);
  const saved = bookmarks.saved.has(sig);
  const patch = stats.patch_label || stats.patch;
  const partial = n && stats.emerging_comps[sig].partial;
  const body = <>
    <ChampionIcon name={stats.champion_names?.[carry] || name} src={championMeta[carry]?.icon || stats.champion_icons?.[carry]} size={36} />
    <span className="pc-name"><strong>{name}</strong>
      <small>{ranked ? "Ranked" : partial ? "At least " + n + " boards" : n ? n + " / " + floor + " boards" : "Awaiting data"} · {patch}</small>
      {!!n && <span className="pc-meter" aria-hidden><i style={{width: n / floor * 100 + "%"}} /></span>}
    </span>
    {guide && !single && <span className="pc-history"><History size={14} aria-hidden />
      {archive.patch_label || archive.patch} Guide <ChevronDown size={14} aria-hidden /></span>}
  </>;
  return <div className="pc-entry">
    <div className="pc-summary">
      {guide && !single ? <button type="button" className="pc-toggle" aria-expanded={expanded}
        aria-label={"Historical Guide for " + name} onClick={() => setExpanded(!expanded)}>{body}</button>
        : <div className="pc-toggle">{body}</div>}
      <button type="button" className="icon-btn pc-save" aria-label={(saved ? "Unsave " : "Save ") + name}
        aria-pressed={saved} onClick={() => bookmarks.toggle(sig)}>
        <Bookmark size={17} fill={saved ? "currentColor" : "none"} aria-hidden />
      </button>
    </div>
    {!ranked && <SampleLinks {...{ sig, context }} />}
    {guide && expanded && <ArchiveBoard {...{ row, context }} />}
  </div>;
}

export function SharedReference({ sig, context, onClose }) {
  const row = patchRow(sig, context.stats, context.archive);
  return <Dialog title={row.guide ? "Historical Guide" : "Emerging Comp"} onClose={onClose}>
    <p className="pc-note">No ranking yet for {sampleLabel(context.stats.slice_label)} on Patch {context.stats.patch_label || context.stats.patch}.
      {!context.bookmarks.saved.has(sig) && " Save this comp to track it."}</p>
    <WatchRow single {...{ row, context }} />
  </Dialog>;
}

function GuideList({ context, mode, query }) {
  const [filter, setFilter] = useState(query);
  const rows = context[mode].filter(row => !filter || matchesSearch(row.name, filter));
  return <>
    <p className="pc-note">{mode === "emerging"
      ? "These comps have limited data in this sample. They need " + context.floor + " boards to rank. Save one to track it."
      : "Reference lineups from Patch " + context.previousLabel + ". These boards don’t count toward current rankings."}</p>
    <label className="pc-search"><Search size={16} aria-hidden />
      <input type="search" aria-label="Filter by Comp or Carry" placeholder="Filter by Comp or Carry"
        value={filter} onChange={e => setFilter(e.target.value)} />
    </label>
    {rows.map(row => <WatchRow key={row.sig} {...{ row, context }} />)}
    {!rows.length && <p className="pc-note">No matches. Try a different carry or trait.</p>}
  </>;
}

export function RelatedGuides({ context, query }) {
  if (!query) return null;
  const { emerging, historical, manifest, stats, archive, sliceId } = context;
  const elsewhere = manifest.slices.flatMap(s => s.id === sliceId ? [] : s.guide_keys || []);
  const keys = new Set([...emerging, ...historical].map(r => r.sig).concat(elsewhere));
  const found = [...keys].filter(sig => !Object.hasOwn(stats.comps, sig))
    .map(sig => patchRow(sig, stats, archive)).filter(row => matchesSearch(row.name, query));
  if (!found.length) return null;
  return <div className="pc-related">
    {found.slice(0, 5).map(row => {
      const alternative = otherSamples(manifest, row.sig, sliceId)[0];
      return <a className="pc-live" key={row.sig} href={compLink(row.sig, alternative?.id || sliceId)}>
        {row.name} · {alternative ? sampleLabel(alternative.label) : row.n ? "Emerging" : "Historical · " + context.previousLabel}
        <ArrowUpRight size={14} aria-hidden />
      </a>;
    })}
  </div>;
}

export function PatchBar({ context, query = "", onlySaved = false }) {
  const { early, emerging, previousLabel, historical, waiting, floor, historyFailed, retry } = context;
  const [mode, setMode] = useState("");
  const filtered = waiting.filter(row => !query || matchesSearch(row.name, query));
  const show = early || historical.length || historyFailed || emerging.length || !context.manifest.is_synthetic;
  const matches = rows => query && rows.some(r => matchesSearch(r.name, query)) ? query : "";
  return <>
    {!!show && <div className="pc-strip" aria-label="Patch Coverage" role="group">
      {early && <span className="pc-flag" title={"Fewer than " + EARLY_BOARDS.toLocaleString("en-US") + " global boards"}>
        <i aria-hidden />Early Patch</span>}
      <CoverageButton context={context} />
      <span className="pc-explain">Rankings start at {floor} boards per comp</span>
      <div className="pc-actions">
        {!!emerging.length && <button onClick={() => setMode("emerging")} aria-haspopup="dialog">
          <Sprout size={16} aria-hidden />Emerging <b>{emerging.length}</b>
        </button>}
        {!!historical.length && <button onClick={() => setMode("historical")} aria-haspopup="dialog">
          <History size={15} aria-hidden />{previousLabel} Guides
        </button>}
        {historyFailed && <button onClick={retry}>Retry Previous Guides</button>}
      </div>
    </div>}
    {mode && !!context[mode].length && <Dialog title={mode === "emerging" ? "Emerging Comps" : "Historical Guides"} onClose={() => setMode("")}>
      <GuideList mode={mode} context={context} query={matches(context[mode])} />
    </Dialog>}
    {onlySaved && !!filtered.length && <section className="pc-waiting" aria-label="Saved Comps Awaiting Data">
      <h3>Waiting for Ranked Data <span>{filtered.length}</span></h3>
      <p>These comps will reappear in this sample when they reach {floor} boards. Your bookmarks are saved.</p>
      <div>{filtered.map(row => <WatchRow key={row.sig} {...{ row, context }} />)}</div>
    </section>}
  </>;
}
