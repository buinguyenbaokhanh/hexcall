import React, { useState } from "react";
import { ArrowLeftRight, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, GitFork, Swords } from "lucide-react";
import { UnitPortrait } from "./UnitsPane.jsx";
import { ItemIcon } from "./icons.jsx";
import { metricColor } from "./compRanking.js";
import { num, pct } from "./table.jsx";
import "./pivots.css";

// Prefer the same example the player sees in Positioning. Older snapshots
// have only a list of frequent champions, so label that fallback separately.
function lineup(comp) {
  const ids = comp.lineup_ids?.length ? comp.lineup_ids : (comp.board || []).map(u => u.id);
  return [...new Set(ids)].filter(Boolean);
}

function roster(from, to, championMeta = {}) {
  const entries = [...(from.board || []), ...(to.board || [])];
  return id => {
    const known = entries.find(u => u.id === id);
    const meta = championMeta[id];
    return { id, name: meta?.name || known?.name || id, icon: meta?.icon || known?.icon, cost: meta?.cost };
  };
}

function changes(from, to) {
  const a = lineup(from), b = lineup(to);
  return {
    keep: a.filter(id => b.includes(id)),
    drop: a.filter(id => !b.includes(id)),
    add: b.filter(id => !a.includes(id)),
  };
}

function alternatives(comp, stats) {
  return Object.entries(stats.comps).flatMap(([sig, other]) => {
    if (sig === comp.sig) return [];
    const { keep, drop, add } = changes(comp, other);
    if (keep.length < 2 || !drop.length && !add.length) return [];
    const target = { ...other, name: stats.comp_names?.[sig] || sig, sig };
    return [{ target, count: keep.length, swaps: add.length + drop.length }];
  }).sort((a, b) => b.count - a.count || a.swaps - b.swaps ||
    a.target.avg_placement - b.target.avg_placement).slice(0, 3);
}

// Only suggest transfers off a departing champion. Both recipients must
// be reported for this exact item in their respective comps. A common item
// does not imply that the entire three-item set has ever been equipped.
function itemOptions(from, to, { keep, drop, add }, itemMeta = {}) {
  const options = [];
  for (const [id, source] of Object.entries(from.item_uses || {})) {
    const target = to.item_uses?.[id];
    const meta = itemMeta[id];
    if (!target?.holders?.length || !meta?.recipe?.length) continue;
    const candidates = [];
    for (const a of source.holders || []) {
      for (const b of target.holders) {
        if (!a.n || !b.n || (!keep.includes(b.id) && !add.includes(b.id))) continue;
        const stays = a.id === b.id && keep.includes(a.id);
        if (!stays && !drop.includes(a.id)) continue;
        candidates.push({ id, meta, stays, before: a, after: b,
          support: Math.min(a.n, b.n), copies: a.n + b.n });
      }
    }
    if (candidates.length) options.push(candidates.sort((a, b) =>
      b.support - a.support || b.copies - a.copies)[0]);
  }
  return options.sort((a, b) => Number(a.stays) - Number(b.stays) || b.support - a.support).slice(0, 3);
}

function SwapGroup({ kind, ids, unit }) {
  return <div className="pv-group" data-action={kind}>
    <h5>{kind} <span>{ids.length}</span></h5>
    <div className="pv-champs">
      {ids.map(id => <div key={id}><UnitPortrait unit={unit(id)} size={30} />
        <span>{unit(id).name}</span>
      </div>)}
      {!ids.length && <small>None</small>}
    </div>
  </div>;
}

function SwapPlan({ from, to, championMeta, itemMeta }) {
  if (!lineup(from).length || !lineup(to).length) return <p>Both lineups are needed to compare champions.</p>;
  const unit = roster(from, to, championMeta);
  const diff = changes(from, to);
  const items = itemOptions(from, to, diff, itemMeta);
  return <>
    {(!from.lineup_ids?.length || !to.lineup_ids?.length) &&
      <p>Using frequent champions where a sampled lineup is unavailable.</p>}
    <div className="pv-plan">
      <SwapGroup kind="Keep" ids={diff.keep} unit={unit} />
      <div className="pv-swaps">
        <SwapGroup kind="Drop" ids={diff.drop} unit={unit} />
        <SwapGroup kind="Add" ids={diff.add} unit={unit} />
      </div>
    </div>
    <div className="pv-items">
      <h4>Item Options <span>Observed copies per holder</span></h4>
      {items.length ? items.map(({ id, meta, stays, before, after }) => (
        <div key={id} className="pv-item">
          <span><ItemIcon src={meta.icon} name={meta.name} size={24} meta={meta} />{meta.name}</span>
          {stays ? <span>Keep on <b>{unit(after.id).name}</b> <small>({num(before.n)} here, {num(after.n)} there)</small></span> :
            <span>{unit(before.id).name} <small>({num(before.n)})</small> <ArrowRight size={14} aria-label="to" />
              <b>{unit(after.id).name}</b> <small>({num(after.n)})</small></span>}
        </div>
      )) : <p>No shared craftable items have enough holder data for these swaps.</p>}
    </div>
  </>;
}

export function PivotComparison({ from, to, championMeta, itemMeta }) {
  const [reverse, setReverse] = useState(false);
  const [a, b] = reverse ? [to, from] : [from, to];
  return <section className="pv-panel pv-compare" aria-label="Lineup Changes">
    <div className="pv-heading">
      <h3>{a.name} <ArrowRight size={18} aria-label="to" /> {b.name}</h3>
      <button type="button" className="pv-action" aria-label="Reverse Pivot" title="Reverse Pivot"
              onClick={() => setReverse(!reverse)}><ArrowLeftRight size={16} /><span>Reverse</span></button>
    </div>
    <SwapPlan from={a} to={b} championMeta={championMeta} itemMeta={itemMeta} />
  </section>;
}

function PivotOptions({ comp, stats, championMeta, itemMeta, onOpenComp }) {
  const [selected, setSelected] = useState(null);
  const choices = alternatives(comp, stats);
  const current = choices.find(c => c.target.sig === selected)?.target || choices[0]?.target;
  return <section className="pv-panel" aria-label="Pivot Options">
    <div className="pv-heading">
      <h3><GitFork size={17} />Pivot Options</h3>
      {current && <button type="button" className="pv-action" onClick={() => onOpenComp(current)}>
        Open Guide <ArrowUpRight size={15} />
      </button>}
    </div>
    {!current ? <p>No other lineup shares two or more champions and changes the roster.</p> : <>
      <p>These lineups keep the most champions from {comp.name}.</p>
      <div className="pv-choices">
        {choices.map(({ target, count }) => (
          <button type="button" key={target.sig} aria-pressed={current.sig === target.sig}
                  aria-label={"Pivot to " + target.name} onClick={() => setSelected(target.sig)}>
            <b>{target.name}</b>
            <span>{count} shared{target.lineup_level && " · Lvl " + target.lineup_level}</span>
            <span><strong style={{ color: metricColor("avg_placement", target.avg_placement) }}>
              {target.avg_placement.toFixed(2)}</strong> avg · {num(target.n)} boards</span>
          </button>
        ))}
      </div>
      <SwapPlan from={comp} to={current} championMeta={championMeta} itemMeta={itemMeta} />
    </>}
  </section>;
}

// The publisher retains the toughest opponents on each side. Include the
// reciprocal rows to surface favourable pairings, without double-counting.
function reportedPairs(comp, counters, stats) {
  const pairs = new Map(counters.map(r => [r.comp, r]));
  for (const [sig, rows] of Object.entries(stats.comp_versus || {})) {
    if (pairs.has(sig)) continue;
    const reverse = rows.find(r => r.comp === comp.sig);
    if (reverse) pairs.set(sig, { comp: sig, games: reverse.games, win_rate: 1 - reverse.win_rate });
  }
  return [...pairs.values()].filter(r => stats.comps[r.comp] && r.games > 0)
    .sort((a, b) => b.games - a.games);
}

const PAGE = 4;

function LobbyResults({ comp, counters, stats, championMeta, onOpenComp }) {
  const [filter, setFilter] = useState("All");
  const [start, setStart] = useState(0);
  const all = reportedPairs(comp, counters, stats);
  const groups = { All: all, "Usually Ahead": all.filter(r => r.win_rate > .5),
    "Usually Behind": all.filter(r => r.win_rate < .5) };
  const rows = groups[filter];
  return <section className="pv-panel" aria-label="Lobby Matchups">
    <div className="pv-heading">
      <h3><Swords size={17} />Lobby Matchups</h3>
      <span>{all.length} reported</span>
    </div>
    <p>How often {comp.name} finished above each rival in the same lobby.</p>
    {!all.length ? <p>Too few shared lobbies to report a comparison.</p> : <>
      <div className="pv-filters">
        {Object.entries(groups).map(([name, entries]) => (
          <button type="button" key={name} aria-pressed={name === filter} disabled={!entries.length}
                  onClick={() => { setFilter(name); setStart(0); }}>{name}</button>
        ))}
      </div>
      {rows.slice(start, start + PAGE).map(row => {
        const sig = row.comp;
        const other = stats.comps[sig];
        const name = stats.comp_names?.[sig] || sig;
        const unit = roster(other, other, championMeta);
        return <div className="pv-match" key={sig}>
          <button type="button" onClick={() => onOpenComp({ ...other, sig, name })}>
            {name}<ArrowUpRight size={15} />
          </button>
          <div className="pv-match-stat">
            <strong data-result={Math.sign(row.win_rate - .5)}>{pct(row.win_rate)} <small>Ahead</small></strong>
            <span>{num(row.games)} comparisons</span>
          </div>
          <div className="pv-match-art">{lineup(other).map(id => (
            <UnitPortrait key={id} unit={unit(id)} size={24} />
          ))}</div>
        </div>;
      })}
      {rows.length > PAGE && <div className="pv-pager">
        <span>{start + 1}–{Math.min(start + PAGE, rows.length)} of {rows.length} pairings</span>
        <button type="button" aria-label="Previous Matchups" disabled={!start}
                onClick={() => setStart(start - PAGE)}><ChevronLeft size={15} /></button>
        <button type="button" aria-label="Next Matchups" disabled={start + PAGE >= rows.length}
                onClick={() => setStart(start + PAGE)}><ChevronRight size={15} /></button>
      </div>}
      <p>These comparisons use final placements. Individual combat results are unavailable.</p>
    </>}
  </section>;
}

export function PivotMatchups(props) {
  return <div className="pv-shell">
    <div className="pv-grid">
      <PivotOptions key={props.comp.sig} {...props} />
      <LobbyResults key={props.comp.sig + "-matchups"} {...props} />
    </div>
  </div>;
}
