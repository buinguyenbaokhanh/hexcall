import React, { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, GitFork } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { craftToDelay } from "./itemFlex.js";
import { carryOf } from "./boardAdvice.js";
import { metricColor } from "./compRanking.js";
import "./item-flex.css";

const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

function Move({ move, comp, itemMeta, stats, championMeta, onOpenComp }) {
  const { id, from, to, kind } = move;
  const item = itemMeta[id];
  const name = item?.name || stats.item_names?.[id] || id;
  const unit = unitId => stats.champion_names?.[unitId] || championMeta[unitId]?.name || unitId;
  const label = <span className="if-item">
    <ItemIcon src={item?.icon || stats.item_icons?.[id]} name={name} size={26} meta={item} />
    <b>{name}</b>
  </span>;
  if (!to) return <div className="if-move" data-kind={kind}>
    {label}
    <span className="if-gap">{kind === "blocked" ? "Locked on " + unit(from.id) :
      kind === "full" ? "No compatible slot" : "No reported holder"}</span>
  </div>;
  return <button type="button" className="if-move" data-kind={kind} aria-haspopup="dialog"
    aria-label={"Inspect " + name + " on " + unit(to.id) + " in " + comp.name}
    onClick={() => onOpenComp({ ...comp, initialItem: id, initialHolder: to.id })}>
    {label}
    <span className="if-recipient">
      {kind === "move" ? <>{unit(from.id)} <ArrowRight size={13} aria-label="to" /></> :
        kind === "stay" ? "Keep on" : "Equip on"}
      <ChampionIcon unitId={to.id} name={unit(to.id)} size={22}
        src={championMeta[to.id]?.icon || stats.champion_icons?.[to.id]} />
      <b>{unit(to.id)}</b>
    </span>
  </button>;
}

function Destination({ route, total, ...props }) {
  const { comp, moves, matched, add, drop, keep } = route;
  const { stats, championMeta, onOpenComp } = props;
  const names = ids => ids.map(id => stats.champion_names?.[id] || championMeta[id]?.name || id).join(", ");
  const blocked = moves.some(m => m.kind === "blocked");
  return <>
    <div className="if-stats">
      <strong data-full={matched === total}>{matched}/{total} Items Fit</strong>
      <span>Keep <b>{keep.length}</b></span><span>Drop <b>{drop.length}</b></span><span>Add <b>{add.length}</b></span>
    </div>
    <div className="if-moves">
      {moves.map((move, i) => <Move key={i} move={move} comp={comp} {...props} />)}
    </div>
    {blocked && <p className="if-warning">A locked item needs a remover to reach another reported holder.</p>}
    {!!comp.match?.blocked?.length && <p className="if-warning">Contested · {names(comp.match.blocked)}</p>}
    <div className="if-changes">
      {!!drop.length && <p><b>Drop</b>{names(drop)}</p>}
      {!!add.length && <p><b>Add</b>{names(add)}</p>}
      {!!keep.length && <p><b>Keep</b>{names(keep)}</p>}
    </div>
    <div className="if-guide">
      <p>Comp Avg. <b style={{ color: metricColor("avg_placement", comp.avg_placement) }}>
        {comp.avg_placement?.toFixed(2) ?? "—"}</b> · {comp.n?.toLocaleString()} Boards</p>
      <button type="button" className="ip-action" aria-haspopup="dialog" onClick={() => onOpenComp(comp)}>
        Open Pivot Guide <ArrowUpRight size={14} aria-hidden />
      </button>
    </div>
  </>;
}

export default function ItemFlexibility({ analysis, crafts, comps, ...props }) {
  const [open, setOpen] = useState(false);
  const [near, setNear] = useState(false);
  const [different, setDifferent] = useState(false);
  const [selected, setSelected] = useState("");
  const { source, routes, items, full } = analysis;
  const total = items.length;
  const delay = useMemo(() => open && !different && craftToDelay({ analysis, crafts, comps, itemMeta: props.itemMeta }),
    [open, different, analysis, crafts, comps, props.itemMeta]);
  const otherCarry = routes.filter(r => carryOf(r.comp) && carryOf(r.comp) !== carryOf(source));
  const canChange = !!(carryOf(source) && otherCarry.length);
  const options = different && canChange ? otherCarry : routes;
  const displayed = near ? [...options].sort((a, b) => a.swaps - b.swaps || b.matched - a.matched) : options;
  const current = displayed.find(r => r.comp.sig === selected) || displayed[0];
  const singleName = props.itemMeta[items[0].id]?.name || props.stats.item_names?.[items[0].id] || "this item";
  const summary = full ? plural(full, "other comp") + (full === 1 ? " fits " : " fit ") +
    (total === 1 ? singleName : "all " + total + " items") :
    routes.length ? "Best pivot fits " + routes[0].matched + " of " + total + " items" : "No supported transfers to another roster";
  return <section className="ip-panel if-panel" aria-label="Item Flexibility">
    <button className="if-toggle" type="button" aria-label="View Item Pivots" aria-expanded={open}
      onClick={event => {
        const panel = event.currentTarget.parentElement;
        setOpen(!open);
        if (!open) requestAnimationFrame(() => panel.scrollIntoView({ block: "nearest" }));
      }}>
      <GitFork size={18} aria-hidden />
      <span><b>Item Flexibility</b><small>{summary}</small></span>
      <span className="if-link">{open ? "Close" : "View Pivots"} <ChevronDown size={15} aria-hidden /></span>
    </button>
    {open && <div className="if-body">
      <p>From <b>{source.name}</b> · Champions you keep hold on to their items. Unassigned items can go to any supported holder.</p>
      {delay && <div className="if-delay">
        <ItemIcon name={delay.craft.name} meta={delay.craft} src={delay.craft.icon} size={30} />
        <p>Waiting on <b>{delay.craft.name}</b> keeps <strong>{delay.gain} more {delay.gain === 1 ? "pivot" : "pivots"}</strong> open.
          {" "}The other {total === 2 ? "item fits" : "items fit"} {plural(delay.count, "comp")}.</p>
      </div>}
      {current && <>
        <div className="if-filters">
          <div role="group" aria-label="Rank Pivots">
            {["Item Fit", "Fewest Changes"].map((label, i) => <button type="button" key={label}
              aria-pressed={near === !!i} onClick={() => { setNear(!!i); setSelected(""); }}>{label}</button>)}
          </div>
          {canChange && <label><input type="checkbox" checked={different}
            onChange={e => { setDifferent(e.target.checked); setSelected(""); }} />New Carry</label>}
        </div>
        <label className="ip-select if-picker">
          <select aria-label="Pivot Destination" value={current.comp.sig} onChange={e => setSelected(e.target.value)}>
            {displayed.map(r => <option key={r.comp.sig} value={r.comp.sig}>
              {r.comp.name} · {r.matched}/{total} Fit
            </option>)}
          </select>
          <ChevronDown size={16} aria-hidden />
        </label>
        <Destination route={current} total={total} {...props} />
      </>}
      <p className="if-note">Pivots require a different roster. Every item needs a reported holder and space to equip it. The items may come from different matches.</p>
    </div>}
  </section>;
}
