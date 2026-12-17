import React from "react";
import { ArrowRight, Check, ChevronDown, ChevronRight, Hammer, Layers } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import BuildExplanation from "./BuildExplanation.jsx";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { buildUnlocks } from "./boardAdvice.js";
import "./item-combination.css";

export function ItemCombination({ plan, plans, planFlex, applied, choose, craft, done, components, game, analysis, delay, stats, championMeta, itemMeta, onOpenComp }) {
  const { comp, crafts, equipped, left, unused } = plan;
  const nameOf = id => stats.champion_names?.[id] || championMeta[id]?.name || id;
  const short = Object.fromEntries(components.map(c => [c.id, c.short]));
  const leftovers = components.filter(c => left[c.id]).map(c =>
    c.short + (left[c.id] > 1 ? " × " + left[c.id] : "")).join(", ");
  const carryName = p => p.comp.profile?.carry && nameOf(p.comp.profile.carry);
  const differentCarries = new Set(plans.map(carryName)).size === plans.length;
  const title = applied ? "Items Crafted" : plan === plans[0] ? "Best Combination" : "Alternative Combination";
  return <section className="ip-panel ic-plan" aria-label="Item Combination" data-crafted={applied || undefined}>
    <div className="ic-header">
      <h2>{applied ? <Check size={18} /> : <Layers size={18} />}{title}</h2>
      <span>{crafts.length * 2} Components{applied && " Used"}</span>
    </div>
    {!applied && plans.length > 1 && <div className="ic-options" role="group" aria-label="Compare Combinations">
      {plans.map((p, i) => <button type="button" key={p.key} aria-pressed={p === plan} onClick={() => choose(p.key)}
          aria-label={p.comp.name + " with " + p.crafts.map(r => r.name).join(", ") + ", " + planFlex[i].full + " full pivots"}>
        <span className="if-label">{differentCarries && carryName(p) ? carryName(p) : i === 0 ? "Best Fit" : "Option " + (i + 1)}</span>
        <span className="if-icons">{p.crafts.slice(0, 3).map((r, j) => <ItemIcon plain key={j} src={r.icon} name={r.name} size={22} />)}
          {p.crafts.length > 3 && <small>+{p.crafts.length - 3}</small>}</span>
        <small className="if-total">{planFlex[i].full} {planFlex[i].full === 1 ? "Pivot" : "Pivots"}</small>
      </button>)}
    </div>}
    <button className="ic-comp" type="button" onClick={() => onOpenComp(comp)} aria-label={"View Build for " + comp.name}>
      <strong>{comp.name}</strong><span>Build Guide <ChevronRight size={15} /></span>
    </button>
    <div className="ic-list" aria-live="polite">
      {crafts.map((row, i) => {
        const holder = row.holder.id;
        return <button className="ic-row" type="button" key={i}
            aria-label={"View " + row.name + " on " + nameOf(holder) + " in " + comp.name}
            onClick={() => onOpenComp({ ...comp, initialItem: row.id, initialHolder: holder })}>
          <ItemIcon src={row.icon} name={row.name} size={36} meta={row} />
          <span className="ic-item"><b>{row.name}</b>
            <small>{row.recipe.map(part => short[part.id] || part.name).join(" + ")}</small></span>
          <ArrowRight size={15} aria-hidden />
          <span className="ic-holder">
            <ChampionIcon unitId={holder} name={nameOf(holder)} size={28}
              src={championMeta[holder]?.icon || stats.champion_icons?.[holder]} />
            <b>{nameOf(holder)}</b>
          </span>
        </button>;
      })}
    </div>
    {!!equipped.length && <p className="ic-owned"><b>Already Built</b> {equipped.map(r =>
      (r.name || stats.item_names?.[r.id] || r.id) + " on " + nameOf(r.holder.id)).join(" · ")}</p>}
    {!!Object.keys(unused).length && <p className="ic-unused"><b>Unassigned</b> {Object.keys(unused)
      .map(id => (itemMeta[id]?.name || stats.item_names?.[id] || id) + (unused[id] > 1 ? " × " + unused[id] : "")).join(", ")}</p>}
    <div className="ic-footer">
      <p>{leftovers ? <>Left Over <b>{leftovers}</b></> :
        <><Check size={14} /> {applied ? "All components used" : "Uses all components"}</>}</p>
      {applied ? <button className="ip-action" type="button" onClick={done}>Done</button> :
        <button className="ip-action ic-craft" type="button" onClick={craft}><Hammer size={15} />Craft {crafts.length} Items</button>}
    </div>
    {applied && <BuildUnlocks rules={buildUnlocks(comp, game, [...crafts, ...equipped].map(row => row.holder.id))} />}
    {applied && <BuildExplanation {...{ plan, comp, game, analysis, delay, stats, championMeta, itemMeta }} />}
    <details className="ip-evidence">
      <summary>Item Counts & Ranking <ChevronDown size={14} /></summary>
      <p>HexCall reserves slots for built items, then looks for the most crafts that fit one lineup. Your board, augments and how often each champion held an item help rank the options.</p>
      {crafts.map((row, i) => <p key={i}>
        <b>{nameOf(row.holder.id)}</b> held {row.holder.n.toLocaleString()} of {comp.item_uses[row.id].n.toLocaleString()} {row.name} copies in {comp.name}.
      </p>)}
      <p>Counts are per item. The full combination may come from different matches.</p>
    </details>
  </section>;
}
