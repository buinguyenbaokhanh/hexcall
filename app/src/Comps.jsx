import { PatchBar, RelatedGuides } from "./PatchCoverage.jsx";
import { planRankings } from "./planRanking.js";
import { VIEWS, preferredLayout } from "./compLayout.js";
import ActionButton from "./ActionButton.jsx";
import { useListingState } from "./browse.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp, Eye, EyeOff, Bookmark, Check, ChevronDown, Columns2, Crown, Undo2,
  MousePointerClick, Layers, ListFilter, LockKeyhole, Search, SlidersHorizontal, X, ArrowUpToLine, ArrowUpRight,
} from "lucide-react";
import { navigate, usePageQuery } from "./Navigation.jsx";
import { ChampionIcon, ItemButton } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { assignTiers, TIER_COLORS } from "./tiers.jsx";
import { COST_COLORS } from "./table.jsx";
import { lineupProfile, lineupUnits, metricColor, metrics, normalize, playstyle, rankingContext, searchTerm, selectComps, styleOptions } from "./compRanking.js";
import { PivotComparison } from "./Pivots.jsx";
import { compRate, sampleEvidence } from "./compEvidence.js";
import { SampleConfidence } from "./RankingStats.jsx";
import { placementInterval, sampleConfidence } from "./rankingStats.js";
import Dialog from "./Dialog.jsx";
import CompDetail from "./CompDetail.jsx";
import LineupTraits from "./LineupTraits.jsx";
import { CategoryButton, CategoryFilters, CompName, Playstyle, RankingGuide, SampleFlag } from "./CompLabels.jsx";
import { CompCopyActions } from "./TeamCodeButton.jsx";
import "./comps.css";
import { PinTarget } from "./RankedMode.jsx";
import { unlockFor, SONA, SONA_GOAL, SERAPHINE, SMEECH } from "./unlocks.js";

const BATCH = 20;
const DEFAULT_SORT = { key: "plan_rank", asc: true };
const sortOptions = [{ ...DEFAULT_SORT, label: "Plan Rank" }, ...metrics];
const TIERS = ["S", "A", "B", "C", "D", "Late"];
const COMP_COLORS = { ...TIER_COLORS, Late: "#b6b1fa" };

function TierButton({ comp, explain }) {
  const label = comp.tier === "Late" ? "Late-game upgrade" : comp.tier + " tier";
  return <button type="button" className="comp-tier" data-late={comp.plan.late}
    aria-label={label + " for " + comp.name + " · Why this rank?"} title="Why this rank?"
    aria-haspopup="dialog" onClick={() => explain(comp)}>{comp.tier}</button>;
}

function requirement(comp) {
  const has = id => comp.board.some(unit => unit.id === id);
  if (has(SONA)) return "Lv. " + unlockFor(SONA).level + " · " + SONA_GOAL;
  if (has(SERAPHINE)) return comp.profile?.carry === SERAPHINE
    ? "4 rerolls before Stage 2 carousel" : "Seraphine · 4 rerolls before Stage 2 carousel";
  if (has(SMEECH) && comp.plan.late) return "Smeech · Lv. 9 and 9 active non-unique traits";
}

function Portrait({ unit, meta, index, compact = false, trait }) {
  const { name, icon, carry } = unit;
  const gate = unlockFor(unit.id);
  return (
    <ChampionButton className="comp-face" unitId={unit.id} unit={unit} name={name}
                    aria-description={gate?.requirement}
                    data-contributor={trait ? !!meta?.traits?.includes(trait) : undefined}
                    tabIndex={index === 0 ? 0 : -1}>
      <span className="comp-frame" data-initial={name?.[0]} style={{ "--cost": COST_COLORS[meta?.cost] || "var(--faint)" }}>
        <ChampionIcon src={meta?.icon || icon} name={name} size={40} />
      </span>
      {gate && <span className="comp-lock" aria-hidden="true"><LockKeyhole size={11} strokeWidth={2.6} /></span>}
      {!compact && <span className="unit-name">{name}</span>}
      {!compact && (Number(unit.star) === 3 ?
        <span className="comp-stars" aria-label="Usually Three Stars">★★★</span> :
        carry && <Crown className="carry" size={15} aria-label="Carry" />)}
    </ChampionButton>
  );
}

// One tab stop each for champions and equipment. An item is a sibling of
// the portrait controls so a touch-generated click cannot inspect the unit.
function moveAlongLineup(event) {
  const group = event.currentTarget;
  const gear = event.target.closest(".comp-gear");
  if (event.key === "ArrowUp" && gear) {
    const unit = [...group.closest(".comp-roster").querySelectorAll(".comp-face")]
      .find(button => button.dataset.championId === gear.dataset.holder);
    if (unit) {
      event.preventDefault();
      unit.focus();
    }
    return;
  }
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const buttons = [...group.querySelectorAll(".comp-face, .item-button")];
  const index = buttons.indexOf(event.target);
  if (index === -1) return;
  event.preventDefault();
  buttons[(index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length].focus();
}

function Equipment({ board, championMeta, items }) {
  const [expanded, setExpanded] = useState(false);
  const priority = u => u.carry ? 2 : /tank/i.test(championMeta[u.id]?.role) ? 1 : 0;
  const holders = board.filter(u => u.items?.length).sort((a, b) => priority(b) - priority(a));
  if (!holders.length) return null;
  const more = holders.length - 2;
  return <div className="comp-equipment" role="group" aria-label="Champion Items"
      aria-description="Use left and right arrows to inspect items. Press up to inspect the holder."
      onKeyDown={moveAlongLineup}>
    {(expanded ? holders : holders.slice(0, 2)).map((u, index) =>
      <div key={u.id} className="comp-gear" role="group" data-holder={u.id} data-carry={u.carry}
          aria-label={u.name + (u.popularItems ? " Item Options" : " Items")}>
        <span className="gear-owner">{u.name}</span>
        <span className="gear-items">
          {u.items.slice(0, 3).map((id, i) => (
            <ItemButton key={i} itemId={id} src={items[id]?.icon || u.item_icons?.[i]}
              name={items[id]?.name || id} meta={items[id]} tabIndex={index === 0 && i === 0 ? 0 : -1} />
          ))}
        </span>
      </div>)}
    {more > 0 && <button type="button" className="gear-toggle" aria-expanded={expanded}
        aria-label={expanded ? "Show Fewer Item Holders" : "Show " + more + " More Item Holders"}
        onClick={() => setExpanded(!expanded)}>
      {expanded ? <ChevronDown size={16} aria-hidden /> : "+" + more}
    </button>}
  </div>;
}

function CompRoster({ comp, championMeta, itemMeta, traitMeta, condensed }) {
  const [trait, inspect] = useState(null);
  return <div className="comp-roster">
    <div className="comp-lineup" style={{ "--slots": Math.max(comp.board.length, 8) }} role="group"
         aria-label={`${comp.name} champions. Use left and right arrows to inspect.`} onKeyDown={moveAlongLineup}>
      {comp.board.map((u, index) => <Portrait key={u.id} index={index} unit={u} meta={championMeta[u.id]}
        trait={trait} />)}
    </div>
    <Equipment board={comp.board} championMeta={championMeta} items={itemMeta} />
    <LineupTraits sample={comp} ids={comp.board.map(u => u.id)} championMeta={championMeta} traitMeta={traitMeta}
      mainTrait={comp.main_trait?.name} limit={condensed ? 3 : undefined} onInspect={inspect} />
  </div>;
}

function metricText(metric, comp) {
  return metric.format(["win_rate", "top4_rate"].includes(metric.key) ? compRate(comp, metric.key) : comp[metric.key]);
}

// In Ranked Mode a guide opens over the list. Pinning and inspecting a
// portrait are separate actions, so neither action moves the player's place.
function RankedRow({ comp, ranked, championMeta, saved, toggle, open, sort, explain }) {
  const { tier, sig, name, board } = comp;
  const extra = metrics.find(m => m.key === (sort.key === "play_rate" ? "play_rate" : "win_rate"));
  const values = [metrics[0], metrics.find(m => m.key === "top4_rate"), extra];
  return <article className="comp-entry rk-row" style={{ "--tier": COMP_COLORS[tier] }}
      data-pinned={ranked.pinned === sig} onClick={e => { if (!e.target.closest("button")) open(comp); }}>
    <TierButton comp={comp} explain={explain} />
    <div className="rk-name">
      <button type="button" aria-label={"View Build for " + name} aria-haspopup="dialog" onClick={() => open(comp)}>
        <CompName comp={comp} />
      </button>
      <span><Playstyle comp={comp} /><small title={comp.evidence.hint || undefined}>
        {comp.n.toLocaleString()} Boards<SampleFlag caution={comp.caution} />
      </small><SampleConfidence comp={comp} compact onOpen={explain} /></span>
    </div>
    <div className="rk-lineup" role="group" aria-label={name + " champions"} onKeyDown={moveAlongLineup}
        style={{ "--slots": Math.max(8, board.length) }}>
      {board.map((unit, index) => <Portrait key={unit.id} compact {...{ unit, index }} meta={championMeta[unit.id]} />)}
    </div>
    <div className="rk-metrics">
      {values.map(m => <span key={m.key} data-sorted={sort.key === m.key}>
        <strong style={{ color: metricColor(m.key, comp[m.key]) }}>{metricText(m, comp)}</strong>
        <small>{m.label}</small>
      </span>)}
    </div>
    <div className="rk-row-buttons">
      <ActionButton type="button" className="icon-btn" aria-pressed={saved}
          aria-label={(saved ? "Unsave " : "Save ") + name} onClick={() => toggle(sig)}>
        <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
      </ActionButton>
      <PinTarget ranked={ranked} sig={sig} name={name} />
    </div>
  </article>;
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
            {metrics.map(metric => {
              const { key, label, asc } = metric;
              const best = (asc ? Math.min : Math.max)(...rows.map((c) => c[key]));
              return <tr key={key}><th scope="row">{label}</th>
                {rows.map((r) => <td key={r.sig} style={{ color: metricColor(key, r[key]) }} data-best={r[key] === best && key !== "n" && key !== "play_rate"}>
                  {metricText(metric, r)}
                </td>)}
              </tr>;
            })}
            <tr><th scope="row">Category</th>{rows.map(r => <td key={r.sig}>{r.category}</td>)}</tr>
            <tr><th scope="row">Sample confidence</th>{rows.map(r =>
              <td key={r.sig}>{sampleConfidence(r.n) || "—"}</td>)}</tr>
            {rows.some(r => placementInterval(r)) && <tr><th scope="row">Avg. place · Approx. 95% interval</th>{rows.map(r =>
              <td key={r.sig}>{placementInterval(r) || "—"}</td>)}</tr>}
            {rows.some(r => r.evidence.label) && <tr><th scope="row">Sample</th>{rows.map(r =>
              <td key={r.sig}>{r.evidence.hint || "—"}</td>)}</tr>}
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
  const metric = metrics.find((m) => m.key === sort.key) || metrics[0];
  return <div className="tier-overview">
    {TIERS.map((tier) => {
      const group = rows.filter((c) => c.tier === tier);
      if (!group.length) return null;
      return <section key={tier} aria-label={tier === "Late" ? "Late-game upgrades" : tier + " Tier"} data-late={tier === "Late"} style={{ "--tier": COMP_COLORS[tier] }}>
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
                <span style={{ color: metricColor(metric.key, c[metric.key]) }}>{metricText(metric, c)} <small>{metric.label}</small></span>
                {c.evidence.label && <span className="tile-sample">{c.evidence.label}</span>}
              </button>
              <SampleConfidence comp={c} compact onOpen={selecting ? null : explain} />
              <LineupTraits sample={c} ids={c.board.map(u => u.id)} championMeta={championMeta} traitMeta={traitMeta}
                mainTrait={c.main_trait?.name} limit={2} />
              {!selecting && <CategoryButton comp={c} onClick={() => explain(c)} />}
              {!selecting && hidden.has(c.sig) && <ActionButton className="tile-restore" onClick={() => onHide(c.sig)}
                  aria-label={"Unhide " + c.name}><Eye size={14} /></ActionButton>}
              {selecting ? marked && <Check size={16} className="tile-check" /> :
                <ActionButton className="tile-save" aria-label={(saved.has(c.sig) ? "Unsave " : "Save ") + c.name}
                        aria-pressed={saved.has(c.sig)} onClick={() => toggle(c.sig)}>
                  <Bookmark size={14} fill={saved.has(c.sig) ? "currentColor" : "none"} />
                </ActionButton>}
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
  const { onlySaved, bookmarks, hiddenComps, savedCount, ranked } = props;
  const { saved, toggle: toggleSaved, temporary } = bookmarks;
  const [notice, setNotice] = useState(null);
  const { saved: hidden, toggle: toggleHidden, temporary: hiddenTemporary } = hiddenComps;
  const [showHidden, setShowHidden] = useListingState("showHidden", false);
  const [comparison, setSelected] = useListingState("selected", null);
  const selected = ranked ? null : comparison;
  const [comparing, setComparing] = useState(false);
  const [limit, setLimit] = useListingState("limit", BATCH);
  const [moreFilters, changeMore] = useListingState("more", false);
  const [rankedFilters, changeRanked] = useListingState("rankedFilters", false);
  const [more, setMore] = ranked ? [rankedFilters, changeRanked] : [moreFilters, changeMore];
  const [view, setView] = useState(preferredLayout);
  const cards = view === "cards";
  const tiers = !ranked && view === "tiers";
  function switchLayout(id) {
    setView(id);
    setExpanded(null);
    try { localStorage.setItem("hexcall:comp-layout", id); } catch { /* Keep the view in memory. */ }
  }
  function reset() {
    setCategory(""); setShowHidden(false); setTier(""); setStyle(""); setMinimum(0); setSort(DEFAULT_SORT);
    setExpanded(null); setLimit(BATCH);
  }
  const [query, edit] = usePageQuery(onlySaved ? "saved" : "comps", reset);
  const filterInput = useRef(null);
  const filterLabel = onlySaved ? "Filter Saved Comps" : "Filter Current Comps";
  function filterList(text) {
    edit(text);
    setLimit(BATCH);
    setExpanded(null);
  }
  function clearFilter() {
    filterList("");
    filterInput.current?.focus({ preventScroll: true });
  }

  const plans = useMemo(() => planRankings(stats), [stats]);
  const rows = useMemo(() => {
    const all = Object.entries(stats.comps).map(([sig, comp]) => {
      const name = stats.comp_names?.[sig] || sig;
      const board = lineupUnits(comp, championMeta, itemMeta).map(u => ({
        ...u, name: championMeta[u.id]?.name || stats.champion_names?.[u.id] || u.name,
      }));
      const itemNames = Object.keys(comp.item_uses || {}).map(id => itemMeta[id]?.name || stats.item_names?.[id]);
      const style = playstyle(comp, championMeta);
      const tokens = [name, style, ...board.map(u => u.name), ...itemNames,
        ...(comp.traits || []).map(t => t.display || stats.trait_names?.[t.name] || t.name)];
      const evidence = sampleEvidence(comp);
      const plan = plans.get(sig);
      return { ...comp, sig, name, board, style, evidence, plan, plan_rank: plan.rank, plan_score: plan.score, profile: lineupProfile(comp, championMeta),
        ...rankingContext(comp, evidence), search: normalize(tokens.join(" ")) };
    });
    // Late-game upgrades have their own section and never consume an S/A slot.
    const normal = assignTiers(all.filter(c => !c.plan.late), "plan_score");
    return [
      ...normal.map(c => c.plan.score >= 4.5 && ["S", "A"].includes(c.tier) ? { ...c, tier: "B" } : c),
      ...all.filter(c => c.plan.late).map(c => ({ ...c, tier: "Late" })),
    ];
  }, [stats, plans, championMeta, itemMeta]);
  const searchItem = query && Object.keys(stats.item_names || {}).find(id =>
    normalize(itemMeta[id]?.name || stats.item_names[id]) === searchTerm(query));
  // The previous detail collapses above the next row. Position the new row
  // after React commits both changes, using the actual responsive toolbar.
  useLayoutEffect(() => {
    const row = openRow.current;
    if (ranked || !expanded || !row) return;
    const bar = tools.current;
    const sticky = getComputedStyle(bar).position === "sticky";
    const top = sticky ? parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + 8
      : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: "instant" });
  }, [expanded]);
  useLayoutEffect(() => {
    const bar = tools.current;
    if (bar && bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1) {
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
  const preview = filtered[0]?.sig || "";
  const setPreview = ranked?.setPreview;
  useLayoutEffect(() => { setPreview?.(preview); }, [preview, setPreview]);
  const toolCount = Number(!!style) + Number(minimum > 0) + Number(!!ranked && !!category);
  const sortMenu = <div className="comp-sort">
    <Options label="Sort Comps" value={sort.key} onChange={(v) => sortBy(sortOptions.find((m) => m.key === v))}>
      {sortOptions.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
    </Options>
    <ActionButton className="hc-control" aria-label="Reverse sort" hint={sort.asc ? "Sort Highest First" : "Sort Lowest First"}
            onClick={() => setSort({ ...sort, asc: !sort.asc })}>
      <ArrowUp size={15} data-reversed={!sort.asc} />
    </ActionButton>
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
    if (savedView !== onlySaved) navigate(savedView ? "saved" : "comps");
  }
  const feedback = notice && <CompNotice key={notice.action} notice={notice} dismiss={setNotice}
    undo={notice.undoSig ? () => hide(notice.undoSig) : undefined} />;
  const storageWarning = (temporary || hiddenTemporary) && <p className="text-sm mt-3 text-[var(--warn)]" role="status">
    Browser storage is unavailable. Changes to saved and hidden comps will reset on reload.
  </p>;
  const onlyWaiting = onlySaved && savedCount === props.patchContext.waiting.length;
  const patchBar = <PatchBar key={sliceId + ":" + stats.patch} context={props.patchContext} onlySaved={onlySaved} query={onlyWaiting ? "" : query} />;
  if (onlyWaiting) return (
    <section className={savedCount ? "comp-empty pc-all-waiting" : "comp-empty"}>
      {savedCount ? patchBar : <>
        <Bookmark size={28} aria-hidden />
        <h3>No Saved Comps in This Sample</h3>
        <p>Use the bookmark icon on a team comp to save it here on this device.</p>
      </>}
      <button className="hc-control" onClick={() => switchView(false)}>Browse All Comps</button>
      {storageWarning}
      {feedback}
    </section>
  );
  return (
    <section className="comp-browser" aria-label="Team comp rankings" data-layout={ranked ? "ranked" : view}
             data-comparing={!!selected}>
      {patchBar}
      {!ranked && <div className="comp-tabs">
        <button id="all-comps" ref={firstTab} aria-pressed={!onlySaved} onClick={() => switchView(false)}>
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
            <ActionButton key={id} aria-label={label} aria-pressed={view === id} onClick={() => switchLayout(id)}>
              <Icon size={16} /><span className="view-label">{short}</span>
            </ActionButton>
          ))}
        </div>
        <button className="hc-control compare-start" aria-pressed={!!selected}
                onClick={() => { setSelected(selected ? null : []); setExpanded(null); }}>
          {selected ? <X size={16} /> : <Columns2 size={16} />}{selected ? "Cancel" : "Compare"}
        </button>
      </div>}
      {storageWarning}
      <div className="comp-tools" ref={tools}>
        <div className="comp-search hc-control" data-filtered={!!query}>
          <ListFilter size={18} aria-hidden />
          <input ref={filterInput} aria-label={filterLabel} placeholder={filterLabel}
                 aria-description="Match a comp, champion, trait or item in this list."
                 autoComplete="off" spellCheck={false} value={query} onChange={e => filterList(e.target.value)}
                 onKeyDown={e => {
                   if (query && e.key === "Escape" && !e.nativeEvent.isComposing) {
                     e.preventDefault();
                     clearFilter();
                   }
                 }} />
          {query && <ActionButton aria-label="Clear Comp Filter" hint="Clear Filter (Esc)" onClick={clearFilter}><X size={16} /></ActionButton>}
        </div>
        <button className="hc-control filter-more" aria-label="Filters and sorting" aria-expanded={more} onClick={() => setMore(!more)}>
          <SlidersHorizontal size={15} /> <span>Filters</span>{toolCount > 0 && <b>{toolCount}</b>}
        </button>
        <div className="tier-group" role="group" aria-label="Filter by tier">
          {["", ...TIERS].map((t) => <button key={t} aria-pressed={tier === t} aria-label={t === "Late" ? "Late Game" : t ? `Tier ${t}` : "All Tiers"}
            style={{ "--tier": COMP_COLORS[t] || "var(--accent)" }} onClick={() => { setTier(t); setLimit(BATCH); }}>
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
          {ranked && <CategoryFilters value={category} choose={next => {
            setCategory(next); setLimit(BATCH);
          }} explain={() => setGuide({})} />}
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
          <span className="filter-hint">Try a champion, trait, item or comp name.</span>
          <span className="with-pointer">Hover for champion stats, item recipes or the champions behind each trait</span>
          <span className="with-touch">Tap a champion for class and stats · Tap an item for its recipe</span>
        </div>
        {!hiddenCount && <span className="rank-basis">{searchItem ? "Includes reported item holders" : "Plan Rank separates late upgrades"} · Select a tier badge for details</span>}
        {hiddenCount > 0 && <button className="show-hidden" type="button" aria-pressed={showHidden}
          onClick={() => { setShowHidden(!showHidden); setLimit(BATCH); }}>
          {showHidden ? <EyeOff size={14} /> : <Eye size={14} />}
          {showHidden ? "Back to Results" : "Show Hidden (" + hiddenCount + ")"}
        </button>}
      </div>
      {filtered.length > 0 ? <>
        {ranked ? <div className="comp-list">
          {filtered.slice(0, limit).map(comp => <RankedRow key={comp.sig} saved={saved.has(comp.sig)}
            {...{ comp, ranked, championMeta, toggle, sort }} open={openBuild} explain={setGuide} />)}
        </div> : tiers ? <TierOverview explain={setGuide} rows={filtered} championMeta={championMeta} traitMeta={traitMeta} sort={sort} saved={saved}
                              toggle={toggle} chosen={chosen} selecting={!!selected} onOpen={openBuild}
                              onSelect={select} hidden={hidden} onHide={hide} /> : <>
        <div className="comp-list">
          {filtered.slice(0, limit).map((c) => {
            const open = expanded === c.sig && !selected;
            const marked = selected?.includes(c.sig);
            const blocked = !!selected && chosen.length === 2 && !marked;
            const gate = requirement(c);
            const activate = () => {
              if (selected) select(c.sig);
              else if (cards) openBuild(c);
              else setExpanded(open ? null : c.sig);
            };
            return (
              <article key={c.sig} ref={open ? openRow : null} data-open={open} data-hidden={hidden.has(c.sig)} data-selected={marked} className="comp-entry" style={{ "--tier": COMP_COLORS[c.tier] }}>
                <div className="comp-grid comp-summary" onClick={(e) => {
                  if (!e.target.closest("button, dialog, .comp-equipment") && !blocked) activate();
                }}>
                  <TierButton comp={c} explain={setGuide} />
                  <div className="comp-title">
                    <button onClick={activate} data-long={c.name.length >= 19 || undefined} disabled={blocked} aria-expanded={selected || cards ? undefined : open} aria-haspopup={cards && !selected ? "dialog" : undefined}
                            aria-pressed={marked}><CompName comp={c} /></button>
                    <span className="comp-subtitle">
                      <Playstyle comp={c} />
                      <span className="board-label" data-sorted={sort.key === "n"}>
                        {c.n.toLocaleString()} Boards{c.evidence.small && <SampleFlag caution={c.caution} />}
                      </span>
                    </span>
                    {gate && <span className="comp-quest"><LockKeyhole size={13} aria-hidden />{gate}</span>}
                  </div>
                  {!open && <CompRoster comp={c} {...{ championMeta, itemMeta, traitMeta }} condensed={!cards} />}
                  <div className="comp-measures">
                    {metrics.filter((m) => m.key !== "n").map((m) => (
                      <span className={`comp-metric ${m.key}`} key={m.key} data-sorted={sort.key === m.key}>
                        <strong style={{ color: metricColor(m.key, c[m.key]) }}>{metricText(m, c)}</strong>
                        <small>{m.label}</small>
                      </span>
                    ))}
                    <SampleConfidence comp={c} onOpen={selected ? null : setGuide} />
                  </div>
                  <div className="comp-actions">
                    {selected ? (
                      <ActionButton className="icon-btn comp-check" aria-pressed={marked} disabled={blocked}
                              aria-label={`Select ${c.name} for comparison`} onClick={activate}>
                        {marked && <Check size={16} />}
                      </ActionButton>
                    ) : <>
                      <CompCopyActions comp={c} sliceId={sliceId} compact
                        onCopied={field => setNotice({ name: field, action: "Copied" })} />
                      <ActionButton type="button" className="icon-btn hide-comp"
                              aria-label={(hidden.has(c.sig) ? "Unhide " : "Hide ") + c.name} onClick={() => hide(c.sig)}>
                        {hidden.has(c.sig) ? <Eye size={16} /> : <EyeOff size={16} />}
                      </ActionButton>
                      <ActionButton className="icon-btn" aria-label={`${saved.has(c.sig) ? "Unsave" : "Save"} ${c.name}`}
                              aria-pressed={saved.has(c.sig)} onClick={() => toggle(c.sig)}>
                        <Bookmark size={17} fill={saved.has(c.sig) ? "currentColor" : "none"} />
                      </ActionButton>
                      <CategoryButton comp={c} onClick={() => setGuide(c)} />
                      <ActionButton className="icon-btn view-comp" onClick={activate} aria-expanded={cards ? undefined : open} aria-haspopup={cards ? "dialog" : undefined}
                              aria-label={`${open ? "Close" : "View"} Build for ${c.name}`}>
                        {cards ? <ArrowUpRight size={18} /> : <ChevronDown size={18} />}
                      </ActionButton>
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
            const control = ranked ? filterInput.current : firstTab.current;
            control.focus({ preventScroll: true });
            control.scrollIntoView({ block: "start" });
          }}><ArrowUpToLine size={15} />Back to Filters</button>
        </div>
      </> : <div className="comp-empty">
        {hiddenCount && !showHidden ? <>
          <EyeOff size={25} /><h3>All Matching Comps Are Hidden</h3>
          <button onClick={() => setShowHidden(true)}>Show Hidden Comps</button>
        </> : <>
          <Search size={25} /><h3>{rows.length ? "No Matching Comps" : "No Ranked Comps in This Sample"}</h3>
          <p>{rows.length ? "Try a champion, item or trait, or clear your filters." : "Choose another ranked sample above."}</p>
          {!onlySaved && <RelatedGuides context={props.patchContext} query={query} />}
        </>}
      </div>}
      {guide && <RankingGuide comp={rows.find(row => row.sig === guide.sig)} stats={stats} onClose={() => setGuide(null)} />}
      {feedback}
      {comparing && chosen.length === 2 && <Comparison rows={chosen} championMeta={championMeta} itemMeta={itemMeta} onClose={() => setComparing(false)} onOpen={openBuild} />}
    </section>
  );
}
