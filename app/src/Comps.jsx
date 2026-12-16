import { useListingState } from "./browse.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp, Eye, EyeOff, Bookmark, Check, ChevronDown, Columns2, Crown, BarChartHorizontal, Undo2,
  MousePointerClick, Layers, Search, SlidersHorizontal, X, LayoutGrid, List, ArrowUpToLine, ArrowUpRight,
} from "lucide-react";
import { usePageQuery } from "./Navigation.jsx";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { assignTiers, TIER_COLORS } from "./tiers.jsx";
import { COST_COLORS } from "./table.jsx";
import { lineupProfile, lineupUnits, metricColor, metrics, normalize, playstyle, rankingContext, searchTerm, selectComps, styleOptions } from "./compRanking.js";
import { PivotComparison } from "./Pivots.jsx";
import Dialog from "./Dialog.jsx";
import CompDetail from "./CompDetail.jsx";
import LineupTraits from "./LineupTraits.jsx";
import { CategoryButton, CategoryFilters, CompName, Playstyle, RankingGuide, SampleFlag } from "./CompLabels.jsx";
import { CompCopyActions } from "./TeamCodeButton.jsx";
import "./comps.css";

const BATCH = 20;
const VIEWS = [
  { id: "rows", label: "List View", short: "List", Icon: List },
  { id: "tiers", label: "Tier View", short: "Tiers", Icon: BarChartHorizontal },
  { id: "cards", label: "Card View with Champion Names", short: "Cards", Icon: LayoutGrid },
];
const DEFAULT_SORT = { key: "avg_placement", asc: true };
const TIERS = ["S", "A", "B", "C", "D"];

function useCompSet(setNumber, group) {
  const key = `hexcall:${group}:${setNumber}`;
  const [temporary, setTemporary] = useState(false);
  const [saved, setSaved] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); }
    catch { return new Set(); }
  });
  function toggle(sig) {
    const next = new Set(saved);
    if (next.has(sig)) next.delete(sig);
    else next.add(sig);
    setSaved(next);
    try {
      if (next.size) localStorage.setItem(key, JSON.stringify([...next]));
      else localStorage.removeItem(key);
    } catch { setTemporary(true); }
  }
  return { saved, toggle, temporary };
}

function Portrait({ unit, meta, items, index, compact = false, trait }) {
  const { name, icon, carry } = unit;
  return (
    <ChampionButton className="comp-face" unitId={unit.id} unit={unit} name={name}
                    data-contributor={trait ? !!meta?.traits?.includes(trait) : undefined}
                    tabIndex={index === 0 ? 0 : -1}>
      <span className="comp-frame" data-initial={name?.[0]} style={{ "--cost": COST_COLORS[meta?.cost] || "var(--faint)" }}>
        <ChampionIcon src={meta?.icon || icon} name={name} size={40} />
      </span>
      {!compact && <span className="unit-name">{name}</span>}
      {!compact && (Number(unit.star) === 3 ?
        <span className="comp-stars" aria-label="Usually Three Stars">★★★</span> :
        carry && <Crown className="carry" size={15} aria-label="Carry" />)}
      {!compact && !!unit.items?.length && <span className="comp-gear">
        {unit.items.slice(0, 3).map((id, i) => (
          <ItemIcon key={i} itemId={id} src={items[id]?.icon || unit.item_icons?.[i]} name={items[id]?.name || id} size={14} meta={items[id]} />
        ))}
      </span>}
    </ChampionButton>
  );
}

// One tab stop per lineup. Arrow keys inspect adjacent champions without
// making keyboard users tab through every portrait in the rankings.
function moveAlongLineup(event) {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const portraits = Array.from(event.currentTarget.querySelectorAll(".comp-face"));
  const index = portraits.indexOf(event.target);
  if (index === -1) return;
  event.preventDefault();
  portraits[(index + (event.key === "ArrowRight" ? 1 : -1) + portraits.length) % portraits.length].focus();
}

function CompRoster({ comp, championMeta, itemMeta, traitMeta, condensed }) {
  const [trait, inspect] = useState(null);
  return <div className="comp-roster">
    <div className="comp-lineup" style={{ "--slots": Math.max(comp.board.length, 8) }} role="group"
         aria-label={`${comp.name} champions. Use left and right arrows to inspect.`} onKeyDown={moveAlongLineup}>
      {comp.board.map((u, index) => <Portrait key={u.id} index={index} unit={u} meta={championMeta[u.id]}
        items={itemMeta} trait={trait} />)}
    </div>
    <LineupTraits ids={comp.board.map(u => u.id)} championMeta={championMeta} traitMeta={traitMeta}
      mainTrait={comp.main_trait?.name} limit={condensed ? 3 : undefined} onInspect={inspect} />
  </div>;
}

function Comparison({ rows, onClose, onOpen, championMeta, itemMeta }) {
  return (
    <Dialog title="Compare Comps" onClose={onClose} wide>
      <PivotComparison from={rows[0]} to={rows[1]} championMeta={championMeta} itemMeta={itemMeta} />
      <div className="compare-wrap">
        <table className="compare-table">
          <thead><tr><th scope="col">Comp</th>
            {rows.map((r) => <th scope="col" key={r.sig}>
              <ChampionIcon unitId={r.board?.find((u) => u.carry)?.id}
                            src={r.board?.find((u) => u.carry)?.icon} name={r.name} size={42} />
              <CompName comp={r} />
            </th>)}
          </tr></thead>
          <tbody>
            {metrics.map(({ key, label, asc, format }) => {
              const best = (asc ? Math.min : Math.max)(...rows.map((c) => c[key]));
              return <tr key={key}><th scope="row">{label}</th>
                {rows.map((r) => <td key={r.sig} style={{ color: metricColor(key, r[key]) }} data-best={r[key] === best && key !== "n" && key !== "play_rate"}>
                  {format(r[key])}
                </td>)}
              </tr>;
            })}
            <tr><th scope="row">Category</th>{rows.map(r => <td key={r.sig}>{r.category}</td>)}</tr>
            <tr><th scope="row">Style</th>{rows.map((r) => <td key={r.sig}>{r.style || "—"}</td>)}</tr>
            <tr><th scope="row">Guide</th>{rows.map((r) => <td key={r.sig}>
              <button className="hc-control" onClick={() => { onClose(); onOpen(r); }}>View Build</button>
            </td>)}</tr>
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

function Options({ label, value, onChange, children }) {
  return <label className="comp-select hc-control">
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
    <ChevronDown size={15} />
  </label>;
}

// The notice lives outside the ranking container so it stays by the bottom
// edge even when a hidden row disappears above the current scroll position.
function CompNotice({ notice, dismiss, undo }) {
  const [paused, pause] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => dismiss(null), 4500);
    return () => clearTimeout(timer);
  }, [notice, paused, dismiss]);
  const { action, name } = notice;
  return createPortal(<div className="comp-notice"
    onPointerEnter={e => { if (e.pointerType === "mouse") pause(true); }}
    onPointerLeave={e => pause(e.currentTarget.contains(document.activeElement))}
    onFocus={() => pause(true)} onBlur={() => pause(false)}>
    {action === "Hidden" ? <EyeOff size={16} /> : <Check size={17} />}
    <span role="status">{name} {action}</span>
    {undo && <button type="button" onClick={undo}><Undo2 size={14} />Undo</button>}
    <button type="button" aria-label="Dismiss Notification" onClick={() => dismiss(null)}><X size={16} /></button>
  </div>, document.body);
}

// Keep the tier boundaries of the whole sample while sorting within each
// tier. The overview always shows all matches, including lower tiers.
function TierOverview({ explain, rows, championMeta, traitMeta, sort, saved, toggle, chosen, selecting, onOpen, onSelect, hidden, onHide }) {
  const metric = metrics.find((m) => m.key === sort.key);
  return <div className="tier-overview">
    {TIERS.map((tier) => {
      const group = rows.filter((c) => c.tier === tier);
      if (!group.length) return null;
      return <section key={tier} aria-label={tier + " Tier"} style={{ "--tier": TIER_COLORS[tier] }}>
        <h3>{tier}<small>{group.length} {group.length === 1 ? "Comp" : "Comps"}</small></h3>
        <div className="tier-tiles">
          {group.map((c) => {
            const unit = c.board?.find((u) => u.carry) || c.board?.[0];
            const marked = chosen.some((row) => row.sig === c.sig);
            const blocked = selecting && chosen.length === 2 && !marked;
            const activate = () => selecting ? onSelect(c.sig) : onOpen(c);
            return <article className="tier-tile" key={c.sig} data-selected={selecting && marked}>
              {unit && <Portrait compact unit={unit} meta={championMeta[unit.id]} index={0} />}
              <button className="tile-guide" onClick={activate} disabled={blocked}
                      aria-pressed={selecting ? marked : undefined} aria-haspopup={selecting ? undefined : "dialog"}>
                <strong><CompName comp={c} /></strong>
                <span style={{ color: metricColor(metric.key, c[metric.key]) }}>{metric.format(c[metric.key])} <small>{metric.label}</small></span>
              </button>
              <LineupTraits ids={c.board.map(u => u.id)} championMeta={championMeta} traitMeta={traitMeta}
                mainTrait={c.main_trait?.name} limit={2} />
              {!selecting && <CategoryButton comp={c} onClick={() => explain(c)} />}
              {!selecting && hidden.has(c.sig) && <button className="tile-restore" onClick={() => onHide(c.sig)}
                  aria-label={"Unhide " + c.name} title="Unhide Comp"><Eye size={14} /></button>}
              <SampleFlag caution={c.caution} />
              {selecting ? marked && <Check size={16} className="tile-check" /> :
                <button className="tile-save" aria-label={(saved.has(c.sig) ? "Unsave " : "Save ") + c.name}
                        aria-pressed={saved.has(c.sig)} onClick={() => toggle(c.sig)}>
                  <Bookmark size={14} fill={saved.has(c.sig) ? "currentColor" : "none"} />
                </button>}
            </article>;
          })}
        </div>
      </section>;
    })}
  </div>;
}

export default function Comps(props) {
  const { stats, championMeta, itemMeta, traitMeta, onOpenComp, sliceId } = props;
  const firstTab = useRef(null);
  const tools = useRef(null);
  const openRow = useRef(null);
  const [category, setCategory] = useListingState("category", "");
  const [guide, setGuide] = useState(null);
  const [tier, setTier] = useListingState("tier", "");
  const [style, setStyle] = useListingState("style", "");
  const [minimum, setMinimum] = useListingState("minimum", 0);
  const [sort, setSort] = useListingState("sort", DEFAULT_SORT);
  const [expanded, setExpanded] = useListingState("expanded", null);
  const [onlySaved, setOnlySaved] = useListingState("onlySaved", false);
  const { saved, toggle: toggleSaved, temporary } = useCompSet(stats.tft_set, "saved");
  const [notice, setNotice] = useState(null);
  const { saved: hidden, toggle: toggleHidden, temporary: hiddenTemporary } = useCompSet(stats.tft_set, "hidden");
  const [showHidden, setShowHidden] = useListingState("showHidden", false);
  const [selected, setSelected] = useListingState("selected", null);
  const [comparing, setComparing] = useState(false);
  const [limit, setLimit] = useListingState("limit", BATCH);
  const [more, setMore] = useListingState("more", false);
  const [view, setView] = useState(() => {
    try {
      const layout = localStorage.getItem("hexcall:comp-layout");
      return VIEWS.some((v) => v.id === layout) ? layout : "rows";
    }
    catch { return "rows"; }
  });
  const cards = view === "cards";
  const tiers = view === "tiers";
  function switchLayout(id) {
    setView(id);
    setExpanded(null);
    try { localStorage.setItem("hexcall:comp-layout", id); } catch { /* Keep the view in memory. */ }
  }
  function reset() {
    setCategory(""); setShowHidden(false); setTier(""); setStyle(""); setMinimum(0); setSort(DEFAULT_SORT);
    setExpanded(null); setLimit(BATCH);
  }
  const [query, edit] = usePageQuery("comps", () => { reset(); setOnlySaved(false); });

  const rows = useMemo(() => assignTiers(Object.entries(stats.comps).map(([sig, comp]) => {
    const name = stats.comp_names?.[sig] || sig;
    const board = lineupUnits(comp, championMeta, itemMeta).map(u => ({
      ...u, name: championMeta[u.id]?.name || stats.champion_names?.[u.id] || u.name,
    }));
    const itemNames = Object.keys(comp.item_uses || {}).map(id => itemMeta[id]?.name || stats.item_names?.[id]);
    const style = playstyle(comp, championMeta);
    const tokens = [name, style, ...board.map(u => u.name), ...itemNames,
      ...(comp.traits || []).map(t => t.display || stats.trait_names?.[t.name] || t.name)];
    return { ...comp, sig, name, board, style, profile: lineupProfile(comp, championMeta), ...rankingContext(comp), search: normalize(tokens.join(" ")) };
  })), [stats, championMeta, itemMeta]);
  const searchItem = query && Object.keys(stats.item_names || {}).find(id =>
    normalize(itemMeta[id]?.name || stats.item_names[id]) === searchTerm(query));
  // The previous detail collapses above the next row. Position the new row
  // after React commits both changes, using the actual responsive toolbar.
  useLayoutEffect(() => {
    const row = openRow.current;
    if (!expanded || !row) return;
    const bar = tools.current;
    const sticky = getComputedStyle(bar).position === "sticky";
    const top = sticky ? parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + 8
      : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: "instant" });
  }, [expanded]);
  useLayoutEffect(() => {
    const bar = tools.current;
    if (bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1) {
      bar.parentElement.scrollIntoView({ block: "start" });
    }
  }, [category, tier, query, minimum, style, sort, onlySaved]);
  const sample = useRef(sliceId);
  useLayoutEffect(() => {
    if (sample.current === sliceId) return;
    sample.current = sliceId;
    setStyle("");
    setGuide(null);
    setComparing(false);
    setShowHidden(false);
    setSelected(null);
    setNotice(null);
    setExpanded(null);
    setLimit(BATCH);
  }, [sliceId]);
  const savedCount = rows.filter((c) => saved.has(c.sig)).length;
  const candidates = searchItem ? rows.filter(c => Object.hasOwn(c.item_uses || {}, searchItem)) : rows;
  const matched = selectComps(candidates, { query, tier, style, category, minimum, sort, saved: onlySaved && saved });
  const openBuild = c => onOpenComp({ ...c, initialItem:searchItem || undefined });
  const hiddenCount = matched.filter((c) => hidden.has(c.sig)).length;
  const viewingHidden = showHidden && hiddenCount > 0;
  const filtered = matched.filter((c) => hidden.has(c.sig) === viewingHidden);
  function toggle(sig) {
    setNotice({ name: stats.comp_names?.[sig] || sig, action: saved.has(sig) ? "Unsaved" : "Saved" });
    toggleSaved(sig);
  }
  function hide(sig) {
    if (expanded === sig) setExpanded(null);
    if (hidden.has(sig) && hiddenCount === 1) setShowHidden(false);
    setNotice({ undoSig: hidden.has(sig) ? null : sig, name: stats.comp_names?.[sig] || sig, action: hidden.has(sig) ? "Restored" : "Hidden" });
    toggleHidden(sig);
  }
  const styles = styleOptions(rows);
  const active = Boolean(query || tier || style || minimum || category);
  const toolCount = Number(!!style) + Number(minimum > 0);
  const sortMenu = <div className="comp-sort">
    <Options label="Sort Comps" value={sort.key} onChange={(v) => sortBy(metrics.find((m) => m.key === v))}>
      {metrics.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
    </Options>
    <button className="hc-control" aria-label="Reverse sort" title={sort.asc ? "Ascending" : "Descending"}
            onClick={() => setSort({ ...sort, asc: !sort.asc })}>
      <ArrowUp size={15} data-reversed={!sort.asc} />
    </button>
  </div>;
  const chosen = (selected || []).map(sig => rows.find(c => c.sig === sig)).filter(Boolean);
  const shown = tiers ? filtered.length : Math.min(limit, filtered.length);
  function sortBy(metric) {
    setSort({ key: metric.key, asc: sort.key === metric.key ? !sort.asc : !!metric.asc });
    setLimit(BATCH);
  }
  function select(sig) {
    const ids = chosen.map((c) => c.sig);
    if (ids.includes(sig)) setSelected(ids.filter((s) => s !== sig));
    else if (ids.length < 2) setSelected([...ids, sig]);
  }
  function switchView(savedView) {
    if (savedView !== onlySaved) {
      setOnlySaved(savedView);
      reset();
      edit("");
    }
  }
  return (
    <section className="comp-browser" aria-label="Team comp rankings" data-layout={view}
             data-comparing={!!selected}>
      <div className="comp-tabs">
        <button ref={firstTab} aria-pressed={!onlySaved} onClick={() => switchView(false)}>
          <Layers size={17} />All Comps <span>{rows.length}</span>
        </button>
        <button aria-pressed={onlySaved} onClick={() => switchView(true)}>
          <Bookmark size={16} />Saved <span>{savedCount}</span>
        </button>
        <CategoryFilters value={category} choose={(next) => {
          setCategory(next); setExpanded(null); setLimit(BATCH);
        }} explain={() => setGuide({})} />
        <div className="view-controls" role="group" aria-label="Ranking layout">
          {VIEWS.map(({ id, label, short, Icon }) => (
            <button key={id} aria-label={label} title={label} aria-pressed={view === id} onClick={() => switchLayout(id)}>
              <Icon size={16} /><span className="view-label">{short}</span>
            </button>
          ))}
        </div>
        <button className="hc-control compare-start" aria-pressed={!!selected}
                onClick={() => { setSelected(selected ? null : []); setExpanded(null); }}>
          {selected ? <X size={16} /> : <Columns2 size={16} />}{selected ? "Cancel" : "Compare"}
        </button>
      </div>
      {(temporary || hiddenTemporary) && <p className="text-sm mt-3 text-[var(--warn)]" role="status">Browser storage is unavailable. Saved and hidden comps will reset when you leave this page.</p>}
      <div className="comp-tools" ref={tools}>
        <div className="comp-search hc-control">
          <Search size={17} />
          <input aria-label="Search Comps, Champions, Traits or Items" placeholder="Comp, Champion, Trait or Item"
                 value={query} onChange={(e) => { edit(e.target.value); setLimit(BATCH); }} />
          {query && <button aria-label="Clear Search" onClick={() => edit("")}><X size={16} /></button>}
        </div>
        <button className="hc-control filter-more" aria-label="Filters and sorting" aria-expanded={more} onClick={() => setMore(!more)}>
          <SlidersHorizontal size={15} /> <span>Filters</span>{toolCount > 0 && <b>{toolCount}</b>}
        </button>
        <div className="tier-group" role="group" aria-label="Filter by tier">
          {["", ...TIERS].map((t) => <button key={t} aria-pressed={tier === t} aria-label={t ? `Tier ${t}` : "All Tiers"}
            style={{ "--tier": TIER_COLORS[t] || "var(--accent)" }} onClick={() => { setTier(t); setLimit(BATCH); }}>
            {t || "All Tiers"}
          </button>)}
        </div>
        <div className="comp-options" data-open={more}>
          <Options label="Playstyle" value={style} onChange={(v) => { setStyle(v); setLimit(BATCH); }}>
            <option value="">All Styles</option>
            {styles.map((s) => <option key={s}>{s}</option>)}
          </Options>
          <Options label="Minimum Boards" value={minimum} onChange={(v) => { setMinimum(Number(v)); setLimit(BATCH); }}>
            <option value="0">All Samples</option>
            {[250, 500, 1000, 2000].map((n) => <option key={n} value={n}>{n.toLocaleString()}+ Boards</option>)}
          </Options>
          {sortMenu}
        </div>
      </div>
      {active && <div className="comp-results">
        <span role="status">{filtered.length} matching {filtered.length === 1 ? "comp" : "comps"}</span>
        <button onClick={() => { reset(); edit(""); }}>Clear Filters</button>
      </div>}
      {selected && <div className="compare-bar">
        <span role="status">{chosen.length === 0 ? "Select two comps to compare" : chosen.map((c) => c.name).join("  /  ")}</span>
        <button className="hc-control" onClick={() => setComparing(true)} disabled={chosen.length !== 2}>
          Compare ({chosen.length}/2)
        </button>
      </div>}
      <div className="comp-hints">
        <div className="inspect-hint"><MousePointerClick size={14} aria-hidden />
          <span className="with-pointer">Hover for champion stats, item recipes or the champions behind each trait</span>
          <span className="with-touch">Tap a champion for class and stats</span>
        </div>
        {!hiddenCount && <span className="rank-basis">Tiers reflect final placement · {searchItem ? "Includes reported item holders" : "Open Quick Start for a game plan"}</span>}
        {hiddenCount > 0 && <button className="show-hidden" type="button" aria-pressed={showHidden}
          onClick={() => { setShowHidden(!showHidden); setLimit(BATCH); }}>
          {showHidden ? <EyeOff size={14} /> : <Eye size={14} />}
          {showHidden ? "Back to Results" : "Show Hidden (" + hiddenCount + ")"}
        </button>}
      </div>
      {filtered.length > 0 ? <>
        {tiers ? <TierOverview explain={setGuide} rows={filtered} championMeta={championMeta} traitMeta={traitMeta} sort={sort} saved={saved}
                              toggle={toggle} chosen={chosen} selecting={!!selected} onOpen={openBuild}
                              onSelect={select} hidden={hidden} onHide={hide} /> : <>
        <div className="comp-list">
          {filtered.slice(0, limit).map((c) => {
            const open = expanded === c.sig && !selected;
            const marked = selected?.includes(c.sig);
            const blocked = !!selected && chosen.length === 2 && !marked;
            const activate = () => {
              if (selected) select(c.sig);
              else if (cards) openBuild(c);
              else setExpanded(open ? null : c.sig);
            };
            return (
              <article key={c.sig} ref={open ? openRow : null} data-open={open} data-hidden={hidden.has(c.sig)} data-selected={marked} className="comp-entry" style={{ "--tier": TIER_COLORS[c.tier] }}>
                <div className="comp-grid comp-summary" onClick={(e) => {
                  if (!e.target.closest("button, dialog") && !blocked) activate();
                }}>
                  <span className="comp-tier">{c.tier}</span>
                  <div className="comp-title">
                    <button onClick={activate} data-long={c.name.length >= 19 || undefined} disabled={blocked} aria-expanded={selected || cards ? undefined : open} aria-haspopup={cards && !selected ? "dialog" : undefined}
                            aria-pressed={marked}><CompName comp={c} /></button>
                    <span className="comp-subtitle">
                      <Playstyle comp={c} />
                      <span className="board-label" data-sorted={sort.key === "n"}>
                        {c.n.toLocaleString()} Boards<SampleFlag caution={c.caution} />
                      </span>
                    </span>
                  </div>
                  <CompRoster comp={c} {...{ championMeta, itemMeta, traitMeta }} condensed={!open && !cards} />
                  {metrics.filter((m) => m.key !== "n").map((m) => (
                    <span className={`comp-metric ${m.key}`} key={m.key} data-sorted={sort.key === m.key}>
                      <strong style={{ color: metricColor(m.key, c[m.key]) }}>{m.format(c[m.key])}</strong>
                      <small>{m.label}</small>
                    </span>
                  ))}
                  <div className="comp-actions">
                    {selected ? (
                      <button className="icon-btn comp-check" aria-pressed={marked} disabled={blocked}
                              aria-label={`Select ${c.name} for comparison`} onClick={activate}>
                        {marked && <Check size={16} />}
                      </button>
                    ) : <>
                      <CompCopyActions comp={c} sliceId={sliceId} compact
                        onCopied={field => setNotice({ name: field, action: "Copied" })} />
                      <button type="button" className="icon-btn hide-comp"
                              aria-label={(hidden.has(c.sig) ? "Unhide " : "Hide ") + c.name}
                              title={hidden.has(c.sig) ? "Unhide Comp" : "Hide Comp"} onClick={() => hide(c.sig)}>
                        {hidden.has(c.sig) ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                      <button className="icon-btn" title={saved.has(c.sig) ? "Unsave Comp" : "Save Comp"} aria-label={`${saved.has(c.sig) ? "Unsave" : "Save"} ${c.name}`}
                              aria-pressed={saved.has(c.sig)} onClick={() => toggle(c.sig)}>
                        <Bookmark size={17} fill={saved.has(c.sig) ? "currentColor" : "none"} />
                      </button>
                      <CategoryButton comp={c} onClick={() => setGuide(c)} />
                      <button className="icon-btn view-comp" onClick={activate} aria-expanded={cards ? undefined : open} aria-haspopup={cards ? "dialog" : undefined}
                              aria-label={`${open ? "Close" : "View"} Build for ${c.name}`}>
                        {cards ? <ArrowUpRight size={18} /> : <ChevronDown size={18} />}
                      </button>
                    </>}
                  </div>
                </div>
                {open && <CompDetail key={sliceId + (searchItem || "")} {...props} comp={c} initialItem={searchItem || undefined} />}
              </article>
            );
          })}
        </div>
        </>}
        <div className="comp-end">
          <span>Showing {shown} of {filtered.length} comps</span>
          {shown < filtered.length && <button className="hc-control" onClick={() => setLimit(limit + BATCH)}>Show More <ChevronDown size={15} /></button>}
          <button className="back-to-start" onClick={() => {
            firstTab.current.focus({ preventScroll: true });
            firstTab.current.scrollIntoView({ block: "start" });
          }}><ArrowUpToLine size={15} />Back to Filters</button>
        </div>
      </> : <div className="comp-empty">
        {hiddenCount && !showHidden ? <>
          <EyeOff size={25} /><h3>All Matching Comps Are Hidden</h3>
          <button onClick={() => setShowHidden(true)}>Show Hidden Comps</button>
        </> : onlySaved && !savedCount ? <>
          <Bookmark size={28} /><h3>No Saved Comps in This Sample</h3>
          <p>Bookmark a comp to keep it here on this device. Try another sample to see other saved boards.</p>
          <button className="hc-control" onClick={() => switchView(false)}>Browse All Comps</button>
        </> : <>
          <Search size={25} /><h3>{rows.length ? "No Matching Comps" : "No Ranked Comps in This Sample"}</h3>
          <p>{rows.length ? "Try a champion, item or trait, or clear your filters." : "Choose another ranked sample above."}</p>
        </>}
      </div>}
      {guide && <RankingGuide comp={guide.sig ? guide : null} onClose={() => setGuide(null)} />}
      {notice && <CompNotice key={notice.action} notice={notice} dismiss={setNotice}
        undo={notice.undoSig ? () => hide(notice.undoSig) : undefined} />}
      {comparing && chosen.length === 2 && <Comparison rows={chosen} championMeta={championMeta} itemMeta={itemMeta} onClose={() => setComparing(false)} onOpen={openBuild} />}
    </section>
  );
}
