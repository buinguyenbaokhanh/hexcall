import React, { useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import { ChampionButton } from "./ChampionPeek.jsx";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { scoutingOptions } from "./craftAdvice.js";
import "./craft-advice.css";

export function Timing({ timing }) {
  return <p className="ca-timing" data-wait={timing.wait || undefined}>
    <b>{timing.label}</b> · {timing.reason}
  </p>;
}

export function SampleHolders({ holders, nameOf, iconOf }) {
  const [expanded, setExpanded] = useState(false);
  if (!holders.length) return null;
  return <section className="ca-sample" aria-label="Sample Holders">
    <div className="ca-head">
      <h4>Holders Across All Boards</h4>
      {holders.length > 3 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Fewer" : "All " + holders.length}<ChevronDown size={14} aria-hidden />
      </button>}
    </div>
    <div className="ca-holders">
      {(expanded ? holders : holders.slice(0, 3)).map(({ champion, n, avg_placement, owned, rule }) =>
        <ChampionButton key={champion} unitId={champion} name={nameOf(champion)} className="ca-holder">
          <ChampionIcon src={iconOf(champion)} name={nameOf(champion)} size={32} />
          <span><b>{nameOf(champion)}</b>
            <small>{n.toLocaleString()} {n === 1 ? "copy" : "copies"}</small>
            {Number.isFinite(avg_placement) && <small>{avg_placement.toFixed(2)} avg.</small>}
            {(owned || rule) && <em>{owned ? "Owned" : rule.blocked ? "Unavailable" : rule.expired ? "Check deadline" : "If unlocked"}</em>}
          </span>
        </ChampionButton>
      )}
    </div>
  </section>;
}

export function RecipeCosts({ options, item, preview }) {
  const [expanded, setExpanded] = useState(false);
  if (!options.length) return null;
  return <section className="ca-costs" aria-label="Alternative Recipes">
    <div className="ca-head">
      <h4>Alternative Recipes</h4>
      {options.length > 2 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Fewer" : "All " + options.length}<ChevronDown size={14} aria-hidden />
      </button>}
    </div>
    <div className="ca-columns"><span>Before Crafting</span><span>After {item}</span></div>
    {(expanded ? options : options.slice(0, 2)).map(({ row, after }) =>
      <button key={row.id} className="ca-cost" type="button" onClick={() => preview(row)}
          aria-label={"Preview " + row.name}>
        <ItemIcon plain src={row.icon} name={row.name} size={28} />
        <span><b>{row.name}</b><small>{row.missing.length ? "Needs " + row.missing[0].name : "Ready now"}</small></span>
        <span>Needs {after.map(c => c.name).join(" + ")}</span>
        <ChevronRight size={15} aria-hidden />
      </button>
    )}
  </section>;
}

// This card fills the gap only when no ranked lineup can equip the item.
// Candidate lineups are navigation links, never measured item/comp pairings.
export function ItemAdvice({ row, timing, target, comps, holders, nameOf, evidence, onOpenComp, clearTarget, onDetails }) {
  const measured = comps.some(c => c.item_uses?.[row.id]?.n);
  const scouts = !target && !measured ? scoutingOptions(comps, holders, row.id) : [];
  return <section className="ca-overview ip-panel" aria-label={row.name + " Advice"}>
    <div>
      <button className="ca-title" type="button" onClick={onDetails} aria-label={"View " + row.name + " Recipe"}>
        <ItemIcon plain src={row.icon} name={row.name} size={42} />
        <span><b>{row.name}</b><small>{row.stat?.n ? row.stat.n.toLocaleString() + " boards" : "Limited sample"}
          {Number.isFinite(row.stat?.avg_placement) && " · " + row.stat.avg_placement.toFixed(2) + " avg. place"}</small></span>
        <ChevronDown size={17} aria-hidden />
      </button>
      <Timing timing={timing} />
      {evidence.holders}
      {target ? <button className="ca-clear" type="button" onClick={clearTarget}>Check All Comps <ArrowUpRight size={15} /></button>
        : !!scouts.length && <div className="ca-scout">
          <h4>Lineups to Scout</h4>
          <p>These lineups include a holder. Item use in each comp is unconfirmed.</p>
          {scouts.map(({ comp, champion }) => <button type="button" key={comp.sig} aria-haspopup="dialog"
              onClick={() => onOpenComp(comp)}>
            <b>{comp.name}</b> · {nameOf(champion)}<ArrowUpRight size={14} aria-hidden />
          </button>)}
        </div>}
    </div>
    {evidence.costs}
  </section>;
}
