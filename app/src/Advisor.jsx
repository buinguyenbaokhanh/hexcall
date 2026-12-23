import { pivotOptions } from "./personalPivot.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, Check, ChevronDown, Info, Plus, RotateCcw, Search, X, Zap,
} from "lucide-react";
import { AugmentIcon, ChampionIcon, ItemIcon, carryIdFromSig } from "./icons.jsx";
import { EntryHover, Pairings } from "./Pairings.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { CompName, Playstyle } from "./CompLabels.jsx";
import { compRate, sampleEvidence } from "./compEvidence.js";
import { lineupProfile, lineupUnits, matchesSearch, metricColor, playstyle, matchesStyle, styleOptions, searchTerm } from "./compRanking.js";
import { planRankings } from "./planRanking.js";
import { GamePanel, GameAdvice } from "./AdvisorBoard.jsx";
import { buildUnlocks, hasGame, matchesForPlan, rankForGame } from "./boardAdvice.js";
import { catalogue } from "./augmentCatalogue.js";
import { rankComps, pivotAdvice, fitScore } from "./fit.jsx";
import { TeamCodeButton } from "./TeamCodeButton.jsx";
import "./advisor.css";
import Planner from "./Planner.jsx";
import PivotAssistant, { CurrentHolders, useItemHolders } from "./PivotAssistant.jsx";
import BuildExplanation from "./BuildExplanation.jsx";
import BuildUnlocks, { UnlockActions } from "./BuildUnlocks.jsx";
import { updateUnlock } from "./ChampionUnlocks.jsx";

const RARITY = { Silver: "#bbccde", Gold: "#ffcf76", Prismatic: "#96eddf" };
const STAGES = ["2-1", "3-2", "4-2"];
const EMPTY = [null, null, null];

function AugmentPicker({ entries, chosen, slot, onPick, search }) {
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState("All");
  const [limit, setLimit] = useState(30);
  const [detail, setDetail] = useState(null);
  const list = useRef(null);
  const [expanded, setExpanded] = useState(!chosen.some(Boolean));
  const rarities = Object.keys(RARITY).filter((r) => entries.some((a) => a.rarity === r));
  const term = searchTerm(query);
  const matches = useMemo(() => {
    const rank = (a) => a.term === term ? 0 : a.term.startsWith(term) ? 1 : a.term.includes(term) ? 2 : 3;
    const rows = entries.filter((a) => (rarity === "All" || a.rarity === rarity)
      && matchesSearch(a.searchable, term));
    return term ? rows.sort((a, b) => rank(a) - rank(b)) : rows;
  }, [entries, term, rarity]);
  const selected = (a) => chosen.findIndex((pick) => pick?.name === a.name);

  function filter(text, tier) {
    setQuery(text);
    setRarity(tier);
    setLimit(30);
    setDetail(null);
    list.current.scrollTop = 0;
  }

  function pick(a) {
    if (!a || (selected(a) !== -1 && selected(a) !== slot)) return;
    onPick(a.id);
  }

  return (
    <section className="advisor-picker advisor-panel" aria-label="Augment Picker" data-compact={!expanded || undefined}>
      <div className="advisor-line">
        <h2>{chosen[slot] ? "Replace" : "Choose"} {STAGES[slot]} Augment</h2>
        <small role="status">{matches.length} {matches.length === 1 ? "result" : "results"}</small>
        {chosen.some(Boolean) && <button className="advisor-browse advisor-text" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>{expanded ? "Hide List" : "Browse"} <ChevronDown size={14} /></button>}
      </div>
      <div className="advisor-search">
        <Search size={16} aria-hidden="true" />
        <input ref={search} aria-label="Search Augments" placeholder="Search Augments, Units or Effects"
               value={query} onFocus={() => setExpanded(true)} onChange={(e) => filter(e.target.value, rarity)}
               onKeyDown={(e) => {
                 if (e.key === "Enter" && term && !e.nativeEvent.isComposing) {
                   e.preventDefault();
                   pick(matches[0]);
                 }
                 if (e.key === "Escape") filter("", rarity);
               }} />
        {query && <button aria-label="Clear Search" onClick={() => { filter("", rarity); search.current.focus(); }}><X size={16} /></button>}
      </div>
      {rarities.length > 0 && <div className="advisor-filter" role="group" aria-label="Filter by Rarity">
        {["All", ...rarities].map((r) => (
          <button key={r} aria-pressed={rarity === r} style={{ "--rarity": RARITY[r] }}
                  onClick={() => filter(query, r)}>{r}</button>
        ))}
      </div>}
      <div ref={list} className="advisor-list scroll-thin">
        {matches.slice(0, limit).map((a) => {
          const index = selected(a);
          const open = detail === a.id;
          const blocked = index !== -1 && index !== slot;
          return (
            <div className="advisor-entry" key={a.id} style={{ "--rarity": RARITY[a.rarity] }}>
              <div className="advisor-line">
                <EntryHover as="button" kind="augments" id={a.id} meta={a} tap={false}
                        className="advisor-add" onClick={() => pick(a)} disabled={blocked}
                        aria-label={blocked ? `${a.name} Selected at ${STAGES[index]}` : `Choose ${a.name} for ${STAGES[slot]}`}
                        aria-describedby={`augment-${a.id}`}>
                  <AugmentIcon plain src={a.icon} name={a.name} size={32} />
                  <span>
                    <strong>{a.name}</strong>
                    <small id={`augment-${a.id}`}>{index !== -1 ? `Selected at ${STAGES[index]}`
                      : [a.rarity, ...a.tags.slice(0, 3)].filter(Boolean).join(" · ")}</small>
                  </span>
                  {index !== -1 ? <Check size={15} /> : <Plus size={15} />}
                </EntryHover>
                {a.description && (
                  <button className="advisor-toggle" aria-label={`Effect of ${a.name}`} aria-expanded={open}
                          onClick={() => setDetail(open ? null : a.id)}><ChevronDown size={16} /></button>
                )}
              </div>
              {open && <p className="advisor-effect">
                {a.effects.size > 1 && <strong>{a.effects.size} Effect Variants{"\n"}</strong>}
                {a.description}
                <Pairings kind="augments" id={a.id} />
              </p>}
            </div>
          );
        })}
        {matches.length > limit && <button className="advisor-text" onClick={() => setLimit(limit + 30)}>Show More Augments</button>}
        {!matches.length && <div className="advisor-empty">
          <p>No matching augments.</p>
          {rarity !== "All" && <button className="advisor-text" onClick={() => filter(query, "All")}>Search All Rarities</button>}
          <button className="advisor-text" onClick={() => filter("", "All")}>Clear Filters</button>
        </div>}
      </div>
    </section>
  );
}

function BuildPlan({ comp, itemMeta, stats }) {
  const board = comp.board || [];
  const holder = board.find((u) => u.carry && u.items?.length);
  if (!holder) return <p className="advisor-note">No common carry build in this sample.</p>;

  const components = new Map();
  for (const id of holder.items) {
    for (const c of itemMeta?.[id]?.recipe || []) {
      components.set(c.id, { ...c, n: (components.get(c.id)?.n || 0) + 1 });
    }
  }
  return (
    <div className="advisor-items">
      <h4>{holder.popularItems ? "Popular Items for" : "Recorded Build for"} {holder.name}</h4>
      <div>
        {holder.items.map((id, i) => {
          const name = itemMeta?.[id]?.name || stats.item_names?.[id] || id;
          return <span key={i}><ItemIcon src={holder.item_icons?.[i] || itemMeta?.[id]?.icon}
                       name={name} size={23} meta={itemMeta?.[id]} />{name}</span>;
        })}
      </div>
      {holder.popularItems ? <p>These items were counted separately.</p> : components.size > 0 && <p>Components · {[...components.values()].sort((a, b) => b.n - a.n)
        .map((c) => c.name + (c.n > 1 ? ` ×${c.n}` : "")).join(", ")}</p>}
    </div>
  );
}

function CompCard({ comp, stats, onOpen, featured, itemMeta, championMeta, game, pivotFrom, trait, explanation, recommended }) {
  const carry = comp.board?.find((u) => u.carry);
  const carryId = carry?.id || carryIdFromSig(comp.sig);
  const p = comp.profile;
  const top4 = compRate(comp, "top4_rate");
  const { label, caution } = sampleEvidence(comp);
  const traitRate = trait && comp.traits?.find((t) => (t.display || stats.trait_names?.[t.name]) === trait)?.pct;
  return (
    <article className="advisor-board advisor-panel" data-featured={featured || undefined}>
      <div className="advisor-line">
        <button className="advisor-open" onClick={() => onOpen(comp)} aria-label={`View Build for ${comp.name}`}
          aria-description={caution || undefined}>
          <ChampionIcon unitId={carryId} src={championMeta[carryId]?.icon || carry?.icon || stats.champion_icons?.[carryId]}
                        name={carry?.name || stats.champion_names?.[carryId] || comp.name} size={42} />
          <span>
            <strong><CompName comp={comp} /> <ArrowUpRight size={14} /></strong>
            <small className="advisor-metrics">
              <Playstyle comp={comp} />
              <span><b style={{ color: metricColor("top4_rate", top4) }}>
                {Number.isFinite(top4) ? (top4 * 100).toFixed(1) + "%" : "—"}
              </b> Top 4</span>
              <span>{comp.n.toLocaleString()} Final Boards</span>
              {label && <span className="advisor-evidence" title={caution}>{label}</span>}
            </small>
            {Number.isFinite(traitRate) && <small>{trait} appears on {(traitRate * 100).toFixed(1)}% of these boards</small>}
          </span>
        </button>
        <div className="advisor-stat">
          <strong style={{ color: metricColor("avg_placement", comp.avg_placement) }}>
            {comp.avg_placement.toFixed(2)}
          </strong>
          <small>Avg. Place</small>
        </div>
      </div>
      <div className="advisor-actions">
        {comp.board?.length > 0 && <div className="advisor-roster">
          {comp.board.map((u) => (
            <ChampionButton key={u.id} unitId={u.id} name={u.name}>
              <ChampionIcon name={u.name} src={championMeta[u.id]?.icon || u.icon} size={30} className={u.carry ? "advisor-carry" : ""} />
            </ChampionButton>
          ))}
        </div>}
        <TeamCodeButton code={comp.lineup_code || comp.team_code} />
      </div>
      {!recommended && <BuildUnlocks rules={buildUnlocks(comp, game, comp.match?.gear?.map(r => r.holder.id))} />}
      {explanation}
      {comp.match && <GameAdvice {...{ comp, game, stats, championMeta, itemMeta, featured, pivotFrom, onOpen }} />}
      {featured && <>
        <div className="advisor-explain">
          {p?.finish_level && <p>Typical Finish · Level {p.finish_level}
            {p.reroll && p.three_stars?.length > 0 && ` · Reroll ${p.three_stars.join(", ")}`}</p>}
          {comp.fitPer?.map(({ aug, reasons }) => (
            <p key={aug.id} data-unmatched={!reasons.length || undefined}>
              <strong>{aug.name}</strong> {reasons.join(" ") || "No specific link to this board."}
            </p>
          ))}
        </div>
        {comp.match?.gear.length ? <details className="ad-example">
          <summary>Sample Carry Build <ChevronDown size={14} /></summary>
          <p>This example comes from the wider comp sample and may use different items.</p>
          <BuildPlan comp={comp} itemMeta={itemMeta} stats={stats} />
        </details> : <BuildPlan comp={comp} itemMeta={itemMeta} stats={stats} />}
      </>}
    </article>
  );
}

function NextAugments({ comp, entries, chosen, slot, onPick, ctx }) {
  const rows = useMemo(() => entries
    .filter((a) => !chosen.some((pick) => pick?.name === a.name))
    .map((aug) => ({ aug, ...fitScore(aug, comp, ctx) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6), [entries, chosen, comp, ctx]);
  if (!rows.length) return null;
  return (
    <div className="advisor-next">
      <h3>Augment Options at {STAGES[slot]}</h3>
      <div>
        {rows.map(({ aug, reasons }) => (
          <EntryHover as="button" key={aug.id} kind="augments" id={aug.id} meta={aug} tap={false} onClick={() => onPick(aug.id, slot)}>
            <AugmentIcon plain src={aug.icon} name={aug.name} size={28} />
            <span><strong>{aug.name}</strong><small>{reasons[0]}</small></span>
            <Plus size={15} />
          </EntryHover>
        ))}
      </div>
    </div>
  );
}

function sampleComps(stats, championMeta, itemMeta) {
  const plans = planRankings(stats);
  return Object.entries(stats.comps || {}).map(([sig, c]) => ({
    sig, name: stats.comp_names?.[sig] || sig, ...c, plan: plans.get(sig), profile: lineupProfile(c, championMeta),
    style: playstyle(c, championMeta), board: lineupUnits(c, championMeta, itemMeta),
  }));
}

function BoardResults({ noPlayable, chosen, entries, stats, ctx, onOpenComp, itemMeta, championMeta, onPick, slot, game, comps, ranked, focusId, target, combine, analysis, excluded, recommended }) {
  const picks = chosen.filter(Boolean);
  const custom = hasGame(game);
  const itemName = itemMeta[focusId]?.name || stats.item_names?.[focusId];
  const itemsOnly = game.items.length && !hasGame({ ...game, items: [] }) && !picks.length;
  const matches = ranked.filter((c) => c.fit > 0);
  const best = custom ? ranked[0] : matches[0];
  const opening = !custom && picks.length > 1 && chosen[0] && rankComps(comps, [chosen[0]], ctx)[0];
  const advice = opening && pivotAdvice(opening, ranked, chosen[2] ? 2 : 1);
  const nextSlot = chosen[slot] ? chosen.indexOf(null) : slot;
  const cardProps = { stats, itemMeta, championMeta, game, onOpen: onOpenComp };

  return (
    <section className="advisor-results" aria-label="Comp Suggestions">
      <div className="advisor-line">
        <h2 aria-live="polite">{itemsOnly ? "Comp Matches" : custom ? "Picks for Your Board" : best ? "Closest Match" : "Top Comps by Plan Rank"}</h2>
        <a className="advisor-text" href="#/comps">All Comps <ArrowUpRight size={14} /></a>
      </div>
      {comps.length > 0 && <p className="advisor-note" role="status">
        {noPlayable ? "No sampled lineup fits your champion unlocks. Review the missed champions in Your Board."
          : custom && !ranked.length ? "No supported matches yet. Try another recipe or add more details."
          : focusId ? (target ? "Reported holders for " + itemName + " in " + target.name + "." :
            ranked.length + (ranked.length === 1 ? " lineup uses " : " lineups use ") + itemName + ". Sorted by item coverage, then fit.")
          : combine ? "Matching your built items together. Select one to require it in every result."
          : custom && game.items.length ? "Based on your built items and board details. Missing components are excluded."
          : custom ? "Based on your champions, board and augments. Contested carries and hard-to-reach levels rank lower."
          : !picks.length ? "Add your board or choose an augment to find matching comps."
          : !best ? "No specific match for these picks. These are the top boards overall."
          : `${matches.length} ${matches.length === 1 ? "comp matches" : "comps match"} at least one pick. Sorted by inferred fit, then Plan Rank.`}
      </p>}
      {!comps.length && <p className="advisor-empty">No comps in this sample. Try a different sample above.</p>}
      {best ? <>
        <CompCard key={best.sig} comp={best} {...cardProps} featured recommended={recommended}
          explanation={!recommended && <BuildExplanation comp={best} runnerUp={(custom ? ranked : matches)[1]}
            {...{ stats, itemMeta, championMeta, game, analysis, excluded }} />} />
        {advice && <p className="advisor-note">
          {advice.kind === "reinforce" ? "Your opening comp is still the closest match." :
            <><button className="advisor-text" onClick={() => onOpenComp(advice.anchor)}>{advice.anchor.name}</button>
              {" "}was the closest match for your first pick. {advice.kind === "pivot"
                ? `${best.name} also averages ${advice.gain.toFixed(2)} places better. Compare the builds before switching.`
                : chosen[2] ? "A late switch can mean rebuilding your team and items."
                : "The new match has little or no placement advantage."}</>}
        </p>}
        {custom && ranked.length > 1 && <>
          <h3>Alternative Builds</h3>
          {ranked.slice(1, 3).map(c => <CompCard key={c.sig} comp={c} {...cardProps} pivotFrom={best} />)}
        </>}
        {nextSlot !== -1 && <NextAugments comp={best} entries={entries} chosen={chosen} ctx={ctx}
                                          slot={nextSlot} onPick={onPick} />}
        {!custom && matches.length > 1 && <h3>Other Matches</h3>}
        {!custom && matches.slice(1, 5).map((c) => <CompCard key={c.sig} comp={c} {...cardProps} />)}
      </> : ranked.slice(0, 3).map((c) => <CompCard key={c.sig} comp={c} {...cardProps} />)}
      {best && <div className="advisor-note"><Info size={15} /><p>
        {game.items.length > 0 && "Coverage counts distinct items that fit into the lineup’s slots. Fit considers how often each holder used the item, their placement and your optional inputs. "}
        Avg. Place and Top 4 include all final boards for the comp, even with different items or champions.{picks.length > 0 && " Augment fit is inferred from descriptions."}
      </p></div>}
    </section>
  );
}

const BATCH = 5;
const uniqueNames = (names) => [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));

function BoardExplorer({ ranked, stats, itemMeta, championMeta, onOpenComp, catalogLoading, onRetry, game }) {
  const [style, setStyle] = useState("");
  const [carry, setCarry] = useState("");
  const [trait, setTrait] = useState("");
  const [limit, setLimit] = useState(BATCH);
  const comps = useMemo(() => ranked.map((comp) => ({
    ...comp,
    carryName: comp.board?.find((u) => u.carry)?.name,
    traitNames: (comp.traits || []).map((t) => t.display || stats.trait_names?.[t.name]),
  })), [ranked, stats]);

  // Each control only offers combinations observed in this sample.
  const byStyle = (c) => matchesStyle(c, style);
  const byCarry = (c) => !carry || c.carryName === carry;
  const byTrait = (c) => !trait || c.traitNames.includes(trait);
  const possible = comps.filter((c) => byCarry(c) && byTrait(c));
  const styles = styleOptions(comps);
  const carries = uniqueNames(comps.filter((c) => byStyle(c) && byTrait(c)).map((c) => c.carryName));
  const traits = uniqueNames(comps.filter((c) => byStyle(c) && byCarry(c)).flatMap((c) => c.traitNames));
  const matches = rankForGame(possible.filter(byStyle), game, itemMeta);

  function reset() {
    setStyle("");
    setCarry("");
    setTrait("");
    setLimit(BATCH);
  }

  return (
    <div className="advisor">
      <div className="advisor-columns">
        <div>
          <section className="advisor-preferences advisor-panel" aria-label="Build Preferences">
            <div className="advisor-line">
              <h2>Build Preferences</h2>
              <button className="advisor-text" disabled={!style && !carry && !trait} onClick={reset}>
                <RotateCcw size={14} /> Reset
              </button>
            </div>
            {styles.length > 0 && <fieldset>
              <legend>Playstyle</legend>
              <div className="advisor-filter">
                {["", ...styles].map((s) => (
                  <button key={s} aria-pressed={s === style} disabled={!!s && !possible.some((c) => matchesStyle(c, s))}
                          onClick={() => { setStyle(s); setLimit(BATCH); }}>{s || "All"}</button>
                ))}
              </div>
            </fieldset>}
            <div className="advisor-selects">
              <label>Carry
                <select className="hc-control" aria-label="Carry" value={carry}
                        onChange={(e) => { setCarry(e.target.value); setLimit(BATCH); }}>
                  <option value="">Any Carry</option>
                  {carries.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label>Trait
                <select className="hc-control" aria-label="Trait" value={trait}
                        onChange={(e) => { setTrait(e.target.value); setLimit(BATCH); }}>
                  <option value="">Any Trait</option>
                  {traits.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
            </div>
            <div className="advisor-availability">
              <Info size={15} aria-hidden />
              <p role="status">{catalogLoading ? "Loading augments…" : "Augment matching is unavailable for this sample."}</p>
              {onRetry && <button className="advisor-text" disabled={catalogLoading} onClick={onRetry}>Try Again</button>}
            </div>
          </section>
        </div>
        <section className="advisor-results" aria-label="Comp Suggestions">
          <div className="advisor-line">
            <h2>Suggested Builds</h2>
            <a className="advisor-text" href="#/comps">All Comps <ArrowUpRight size={14} /></a>
          </div>
          <p className="advisor-note" role="status">
            {matches.length ? `${matches.length} ${matches.length === 1 ? "Comp" : "Comps"} · ${hasGame(game) ? "Ranked by Board Fit" : "Sorted by Plan Rank"}`
              : comps.length ? "No matching comps. Reset your preferences to see all builds."
              : "No comps in this sample. Try another sample above."}
          </p>
          {matches.slice(0, limit).map((comp, i) => (
            <CompCard key={comp.sig} comp={comp} stats={stats} itemMeta={itemMeta} onOpen={onOpenComp}
                      featured={i === 0} trait={trait} game={game} championMeta={championMeta} />
          ))}
          {matches.length > limit && <button className="advisor-more hc-control" onClick={() => setLimit(limit + BATCH)}>
            Show More <ChevronDown size={15} />
          </button>}
        </section>
      </div>
    </div>
  );
}

function restoreDraft(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (Array.isArray(saved) && saved.length === STAGES.length) return saved;
  } catch { /* A private browsing session may block storage. */ }
  return EMPTY;
}

function Draft({ entries, storageKey, ...props }) {
  const [ids, setIds] = useState(() => restoreDraft(storageKey));
  const chosen = useMemo(() => ids.map((id) => entries.find((a) => a.id === id) || null), [ids, entries]);
  const [slot, setSlot] = useState(() => Math.max(0, chosen.indexOf(null)));
  const [revision, setRevision] = useState(0);
  const filled = chosen.filter(Boolean).length;
  const search = useRef(null);
  const stages = useRef([]);

  function update(next, active) {
    setIds(next);
    setSlot(active);
    setRevision((i) => i + 1);
    stages.current[active]?.focus({ preventScroll: true });
    stages.current[active]?.scrollIntoView({ block: "nearest" });
    try {
      if (next.some(Boolean)) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The draft still works in memory. */ }
  }

  function pick(id, target = slot) {
    const next = chosen.map((a, i) => i === target ? id : a?.id ?? null);
    const empty = next.indexOf(null);
    update(next, !id || empty === -1 ? target : empty);
  }

  const [expanded, setExpanded] = useState(false);
  const { game, stats, championMeta, itemMeta, onOpenComp, catalogLoading, onRetry } = props;
  const comps = useMemo(() => sampleComps(stats, championMeta, itemMeta), [stats, championMeta, itemMeta]);
  const { ctx } = props;
  const withAugments = useMemo(() => rankComps(comps, chosen, ctx), [comps, chosen, ctx]);
  const assignments = useItemHolders(storageKey, game, itemMeta);
  // The two tools share the same costs, confirmed holders and unlock state.
  const options = useMemo(() => pivotOptions({
    comps: withAugments, game, itemMeta, championMeta, holders: assignments.holders,
  }), [withAugments, game, itemMeta, championMeta, assignments.holders]);
  const transitions = useMemo(() => new Map(options.available.map(r => [r.comp.sig, r])), [options]);
  // Combination planning scores the inventory as a whole. Supply only the
  // board and augment fit here so the top single craft isn't counted twice.
  const contextComps = useMemo(() => rankForGame(withAugments, { ...game, items: [] }, itemMeta, undefined, undefined, transitions),
    [withAugments, game, itemMeta, transitions]);
  const rank = useCallback((focusId, target) => {
    const rows = rankForGame(withAugments, game, itemMeta, focusId, target?.sig, transitions);
    const supported = matchesForPlan(rows, game, focusId);
    return target ? supported.filter(c => c.sig === target.sig) : supported;
  }, [withAugments, game, itemMeta, transitions]);
  const canPick = entries.some(a => a.description || a.refs?.champions?.length || a.refs?.traits?.length);
  const hasContext = filled > 0 || hasGame({ ...game, items: [] });
  const { pivot } = props;
  const board = useRef(null);
  const ready = pivot || props.inventory.recipes.length > 0;
  // Consume the landing choice only once its control exists. Recipes and the
  // Advisor bundle can arrive separately. Back and reload keep the normal URL.
  useEffect(() => {
    if (!ready || !location.hash.startsWith("#/advisor?")) return;
    const params = new URLSearchParams(location.hash.split("?")[1]);
    if (params.get("start") !== (pivot ? "champions" : "items")) return;
    const target = board.current?.querySelector(pivot ? "#ad-owned" : ".ip-grid button");
    if (!target) return;
    params.delete("start");
    history.replaceState(history.state, "", "#/advisor" + (params.size ? "?" + params : ""));
    target.focus({ preventScroll: true });
    if (pivot) {
      // Leave room for suggestions and the bottom navigation on short screens.
      const fits = target.getBoundingClientRect().bottom + 300 <= window.innerHeight;
      target.scrollIntoView({ block: fits ? "nearest" : "center" });
    } else target.closest(".ip-inventory")?.scrollIntoView({ block: "nearest" });
  }, [pivot, ready]);
  const augments = canPick && <button className="advisor-panel ad-augments" type="button"
        aria-label="Your Augments" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Zap size={16} /><strong>Augments</strong>
        {chosen.filter(Boolean).map(a =>
          <AugmentIcon key={a.id} augmentId={a.id} name={a.name} src={a.icon} size={24} />)}
        <small>{filled} / 3</small><ChevronDown size={16} />
      </button>;
  const controls = <>
    <div className="plan-refine">
      <GamePanel key={pivot ? "pivot" : "planner"} {...props} pivot={pivot} augments={augments} excludedCount={comps.length - contextComps.length}>
        <CurrentHolders {...{ stats, championMeta, itemMeta, game, assignments }} />
      </GamePanel>
    </div>
    {canPick && expanded && <section className="ad-edit-augments">
      <div className="advisor-line">
        <h2>Your Augments <small aria-live="polite">{filled} / 3</small></h2>
        <button className="advisor-text" disabled={!filled} onClick={() => update(EMPTY, 0)}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <div className="advisor-stages">
        {STAGES.map((stage, i) => {
          const aug = chosen[i];
          return (
            <div className="advisor-stage" key={stage} data-active={i === slot || undefined}>
              <button ref={(el) => { stages.current[i] = el; }} aria-pressed={i === slot}
                      aria-label={`Stage ${stage}, ${aug?.name || "empty"}`}
                      onClick={() => { setSlot(i); search.current?.focus(); }}>
                {aug ? <AugmentIcon augmentId={aug.id} name={aug.name} src={aug.icon} size={36} /> : <span className="advisor-plus"><Plus size={19} /></span>}
                <span><small>Stage {stage}</small><strong>{aug?.name || "Add Augment"}</strong></span>
              </button>
              {aug && <button aria-label={`Remove ${aug.name}`} className="advisor-remove"
                       onClick={() => pick(null, i)}><X size={16} /></button>}
            </div>
          );
        })}
      </div>
      <AugmentPicker key={revision} entries={entries} chosen={chosen} slot={slot} onPick={pick} search={search} />
      <button className="advisor-text ad-done" onClick={() => setExpanded(false)}>Done <Check size={15} /></button>
    </section>}
  </>;

  return <div className="advisor" ref={board} data-current={hasGame(game) || undefined}>
    {pivot ? <PivotAssistant {...props} options={options} rank={rank} comps={withAugments} controls={controls} assignments={assignments} /> : <>
      <Planner {...props} available={options.available} contextComps={contextComps} rank={rank} controls={controls} comps={comps} hasContext={hasContext}
        renderResults={selection => <BoardResults noPlayable={comps.length > 0 && !contextComps.length} {...props} {...selection} comps={comps} entries={entries}
            chosen={chosen} onPick={pick} slot={slot} />} />
      {!canPick && !catalogLoading && !game.items.length && !hasContext && <BoardExplorer key={stats.slice_id} ranked={withAugments}
        {...{ stats, itemMeta, championMeta, onOpenComp, catalogLoading, onRetry, game }} />}
    </>}
  </div>;
}

export default function Advisor({ inventory, storageKey, pivot, game, change, stats, augmentMeta, itemMeta = {}, championMeta = {}, traitMeta, onOpenComp, catalogLoading, onRetry, itemsLoading, retryItems }) {
  const ctx = useMemo(() => ({
    championNames: stats.champion_names || {},
    traitNames: { ...stats.trait_names, ...Object.fromEntries(
      Object.entries(traitMeta || {}).map(([key, m]) => [key, m.name || key])) },
  }), [stats, traitMeta]);
  const entries = useMemo(() => catalogue(augmentMeta, ctx), [augmentMeta, ctx]);
  const open = comp => onOpenComp(!comp.initialLevel && Number(game.level) >= 4 ? { ...comp, initialLevel: Number(game.level) } : comp);
  return <UnlockActions.Provider value={(id, state) => change(updateUnlock(game, id, state))}>
    <Draft key={storageKey} storageKey={storageKey} entries={entries}
      {...{ ctx, stats, itemMeta, championMeta, game, change, inventory, pivot, catalogLoading, onRetry, itemsLoading, retryItems }}
      onOpenComp={open} />
  </UnlockActions.Provider>;
}
