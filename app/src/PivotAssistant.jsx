import RoundAdvice from "./RoundAdvice.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Coins, Heart, LockKeyhole, Search, Shuffle, Swords, X } from "lucide-react";
import { ChampionIcon, ItemButton, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { CompName } from "./CompLabels.jsx";
import { TeamCodeButton } from "./TeamCodeButton.jsx";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { advisorLink } from "./Navigation.jsx";
import { matchesSearch } from "./compRanking.js";
import { carryOf, slotsNeeded } from "./boardAdvice.js";
import { pivotCopies, unique } from "./pivotGear.js";
import { pivotOptions, transitionTip } from "./personalPivot.js";
import "./personal-pivot.css";

function unitName(id, { stats, championMeta }) {
  const name = championMeta[id]?.name || stats.champion_names?.[id] || id || "Unknown";
  return name === "Akali" && championMeta[id]?.traits?.[0] ? name + " · " + championMeta[id].traits[0] : name;
}
const itemName = (id, ctx) => ctx.itemMeta[id]?.name || ctx.stats.item_names?.[id] || id;
const unitIcon = (id, ctx) => ctx.championMeta[id]?.icon || ctx.stats.champion_icons?.[id];
const itemIcon = (id, ctx) => ctx.itemMeta[id]?.icon || ctx.stats.item_icons?.[id];

// Persist only confirmed holder IDs. If the number of identical items drops,
// we cannot know which copy went away, so ask for their holders again.
export function useItemHolders(storageKey, game, itemMeta) {
  const key = storageKey + ":holders";
  const copies = useMemo(() => pivotCopies(game, itemMeta), [game.items, itemMeta]);
  const [saved, set] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; }
  });
  const holders = useMemo(() => {
    const valid = {};
    const keys = new Set(copies.map(c => c.key));
    const changed = new Set(Object.keys(saved).filter(k => !keys.has(k)).map(k => k.split(":")[0]));
    for (const copy of copies) {
      const unit = saved[copy.key];
      if (unit && !changed.has(copy.id) && game.owned.includes(unit)
          && canEquip(copy, unit, copies, valid, itemMeta)) valid[copy.key] = unit;
    }
    return valid;
  }, [saved, game.owned, copies, itemMeta]);
  useEffect(() => {
    // Track unassigned copies of each equipped item as well. Removing
    // either copy needs to invalidate even an assignment to copy zero.
    const equipped = new Set(Object.keys(holders).map(k => k.split(":")[0]));
    const next = Object.fromEntries(copies.filter(c => equipped.has(c.id))
      .map(c => [c.key, holders[c.key] || ""]));
    if (Object.keys(saved).length !== Object.keys(next).length ||
        Object.keys(next).some(k => saved[k] !== next[k])) set(next);
    try {
      if (equipped.size) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* Keep the current draft usable in this tab. */ }
  }, [key, holders, saved, copies]);
  return { copies, holders, assign: (id, value) => set({ ...holders, [id]: value }) };
}

function canEquip(copy, unit, copies, holders, meta) {
  const occupied = copies.filter(c => c.key !== copy.key && holders[c.key] === unit);
  const slots = c => slotsNeeded(c.id, meta[c.id]);
  return occupied.reduce((sum, c) => sum + slots(c), slots(copy)) <= 3
    && (!unique(meta[copy.id]) || !occupied.some(c => copy.id === c.id));
}

export function CurrentHolders(ctx) {
  const { game, itemMeta, assignments: { copies, holders, assign } } = ctx;
  if (!copies.length || !game.owned.length) return null;
  return <div className="pv-holders">
    <strong>Current Holders</strong> <small>Optional · Kept units keep their items unless you have a remover.</small>
    <div>{copies.map(copy => {
      const { id, key } = copy;
      const label = itemName(id, ctx);
      const suffix = copies.some(c => c.id === id && c.key !== key) ? " #" + (Number(key.split(":").pop()) + 1) : "";
      return <label key={key}>
        <ItemIcon src={itemIcon(id, ctx)} name={label} size={24} plain />
        <span>{label}{suffix}</span>
        <select aria-label={"Current Holder for " + label + suffix} value={holders[key] || ""}
          onChange={e => assign(key, e.target.value)}>
          <option value="">Unassigned</option>
          {game.owned.map(unit => <option value={unit} key={unit} disabled={!canEquip(copy, unit, copies, holders, itemMeta)}>
            {unitName(unit, ctx)}
          </option>)}
        </select>
      </label>;
    })}</div>
  </div>;
}

function Direction({ row, selected, choose, ctx }) {
  const { comp, fit, keep, buy, cost, transfers, moves, action } = row;
  const carry = carryOf(comp);
  return <button type="button" className="pv-choice" aria-pressed={selected} onClick={() => choose(row)}>
    <ChampionIcon name={unitName(carry, ctx)} src={unitIcon(carry, ctx)} size={38} />
    <span className="pv-team">
      <strong><CompName comp={comp} /></strong>
      <small>{row.current && "Current · "}Keep {keep.length} · Buy {buy.length}{moves.length > 0 && " · " + transfers.length + "/" + moves.length + " items"}</small>
    </span>
    <span className="pv-fit" data-fit={fit}>
      <b>{fit === "Preview" ? fit : fit + " Fit"}</b>
      <small>{action}</small>
    </span>
    <span className="pv-price">{cost === null ? "—" : cost + "g"}</span>
  </button>;
}

function Blocked({ row }) {
  return <details className="pv-blocked">
    <summary><LockKeyhole size={14} aria-hidden /><span>{row.comp.name}</span>
      <small>Unavailable · {row.missed.length ? "Missed Unlock" : "No Lineup"}</small>
      <ChevronDown size={14} aria-hidden /></summary>
    {row.missed.length ? row.missed.map(r => <p key={r.id}><b>{r.name}</b> · {r.requirement} {r.hint}</p>) :
      <p>No complete ranked lineup is available to compare.</p>}
  </details>;
}

function UnitList({ title, kind, ids, row, ctx, empty }) {
  return <div className={"pv-units pv-" + kind}>
    <h4>{title} <small>{ids.length}</small></h4>
    <div>{ids.map(id => {
      const name = unitName(id, ctx);
      const lock = row.rules.find(r => r.id === id);
      const contested = row.contested.includes(id);
      const cost = ctx.championMeta[id]?.cost;
      return <ChampionButton key={id} name={name} unitId={id} className="pv-unit">
        <ChampionIcon name={name} src={unitIcon(id, ctx)} size={26} />
        <span>{name}{id === carryOf(row.comp) && <small>Carry</small>}
          {lock && <small>Unlock First</small>}{contested && <small>Contested</small>}</span>
        {kind === "buy" && <b>{cost > 0 ? cost + "g" : "—"}</b>}
      </ChampionButton>;
    })}
    {!ids.length && <small>{empty}</small>}</div>
  </div>;
}

function Equipment({ row, ctx }) {
  return <div className="pv-moves">
    <h4>Item Transfers <small>{row.transfers.length} / {row.moves.length} supported</small></h4>
    {!!row.removeFrom?.length && <p>Use one remover per champion once replacements are ready.
      {" "}Remove all items from {row.removeFrom.map(id => unitName(id, ctx)).join(", ")}.</p>}
    {row.moves.map(({ id, key, kind, from, to, remover }) => {
      const name = itemName(id, ctx);
      const locked = to && row.rules.some(rule => rule.id === to.id);
      const status = to ? (kind === "stay" ? (remover ? "Re-equip on " : "Keep on ") : kind === "move" ? "Move to " : "Equip on ") + unitName(to.id, ctx)
        : remover ? "Leave on bench" : kind === "blocked" ? "Stays equipped · Remover needed to move"
        : kind === "full" ? "No supported slot" : "No recorded holder";
      return <div className="pv-move" key={key} data-supported={!!to}>
        <ItemButton itemId={id} name={name} src={itemIcon(id, ctx)} meta={ctx.itemMeta[id]} size={29} />
        <span>{name}{from && <small>On {unitName(from.id, ctx)}</small>}</span>
        {kind === "stay" ? <Check size={16} /> : <ArrowRight size={16} />}
        <span>{status}{locked && <small>After unlock</small>}
          {kind === "move" && !remover && <small>After selling {unitName(from.id, ctx)} or using a remover</small>}</span>
      </div>;
    })}
    <p>Suggested holders come from recorded builds. Unassigned items are treated as free to equip.</p>
  </div>;
}

function Plan({ row, ctx }) {
  const { comp, keep, buy, sell, cost, shortfall, levelGap, rules } = row;
  const { game } = ctx;
  const name = id => unitName(id, ctx);
  const gold = game.gold !== "" && cost !== null ? Number(game.gold) - cost : null;
  return <>
    <div className="pv-title">
      <h2><CompName comp={comp} /></h2>
      <TeamCodeButton compact code={comp.lineup_code} />
    </div>
    <p className="pv-tip">{transitionTip(row, game, name)}</p>
    <div className="pv-money">
      <div><small>{game.owned.length ? "Unit Cost" : "Full Roster"}</small><b><Coins size={15} /> {cost === null ? "Unknown" : cost + "g"}</b></div>
      <div><small>{shortfall ? "Shortfall" : "After Purchases"}</small>
        <b data-short={!!shortfall}>{gold === null ? "—" : shortfall ? shortfall + "g short" : gold + "g left"}</b></div>
      <div><small>Target Level</small><b>{comp.lineup_level || "—"}{levelGap > 0 && " (+" + levelGap + ")"}</b></div>
    </div>
    <p>One copy per missing champion. Excludes XP, rerolls, upgrades, unlock costs and sale proceeds.</p>
    {!!row.xpGold && <p>Your next level costs {row.xpGold}g. Including units you need at least {row.minimum}g{row.missingGold ? " (" + row.missingGold + "g short)" : ""}.</p>}
    {!!rules.length && <BuildUnlocks rules={rules} />}
    <UnitList title="Keep" kind="keep" ids={keep} empty={game.owned.length ? "No shared champions" : "Add owned champions above"} {...{ row, ctx }} />
    <UnitList title="Buy" kind="buy" ids={buy} empty="You own the entire lineup" {...{ row, ctx }} />
    <UnitList title="Sell" kind="sell" ids={sell} empty="No swaps needed" {...{ row, ctx }} />
    {!!sell.length && <p>Sell only once replacements are ready. Keep any units you still need for unlocks.</p>}
    {!!row.moves.length && <Equipment {...{ row, ctx }} />}
    {!!comp.fit && <p>Augment synergy · {comp.fitPer?.filter(a => a.reasons?.length).map(a => a.aug.name).join(", ")}</p>}
    <div className="pv-actions">
      <button type="button" onClick={() => ctx.onOpenComp({ ...comp, initialLevel: comp.lineup_level })}>
        <Swords size={16} />View Build</button>
      <a href={advisorLink(comp.sig)}>Plan Items <ArrowUpRight size={16} /></a>
    </div>
  </>;
}

function Position({ game }) {
  return <div className="pv-position">
    {game.stage && <span>Stage {game.stage}</span>}{game.level && <span>Lv. {game.level}</span>}
    {game.hp && <span><Heart size={14} />{game.hp} HP</span>}
    {game.gold && <span><Coins size={14} />{game.gold} Gold</span>}
  </div>;
}

export default function PivotAssistant(ctx) {
  const { game, comps, championMeta, itemMeta, controls, assignments, inventory } = ctx;
  const [query, filter] = useState("");
  const [selected, select] = useState("");
  const [all, expand] = useState(false);
  const [target, changeTarget] = useState(null);
  const detail = useRef(null);
  const currentSig = comps.find(c => c.sig === (target ?? inventory.view.compare))?.sig || "";
  const { available, unavailable } = useMemo(() => !currentSig ? ctx.options : pivotOptions({
    comps, game, itemMeta, championMeta, currentSig, holders: assignments.holders,
  }), [comps, game, itemMeta, championMeta, currentSig, assignments.holders, ctx.options]);
  const matches = row => !query.trim() || matchesSearch(row.comp.name, query);
  const selectedRow = available.find(row => row.comp.sig === selected);
  const lost = selected && unavailable.find(row => row.comp.sig === selected);
  const choices = available.filter(matches);
  const blocked = unavailable.filter(matches);
  const shortlist = choices.slice(0, all ? undefined : 3);
  const current = choices.find(row => row.current);
  if (current && !shortlist.includes(current)) shortlist.push(current);
  if (selectedRow && matches(selectedRow) && !shortlist.includes(selectedRow)) shortlist.push(selectedRow);
  const plan = shortlist.includes(selectedRow) ? selectedRow : current || shortlist[0];
  // Keep an explicitly inspected route and its item recipients together.
  // In Auto the Planner may still describe a later, more expensive upgrade.
  const pinned = plan && (plan === selectedRow || plan.current || query.trim()) ? plan.comp : undefined;
  const suggested = useMemo(() => game.owned.length ? ctx.rank(undefined, pinned)[0] || pinned : null,
    [game, ctx.rank, pinned]);
  const personalised = game.owned.length || assignments.copies.length;
  const preview = !personalised && !query.trim() && !currentSig;
  function choose(row) {
    select(row.comp.sig);
    if (detail.current?.getBoundingClientRect().top > window.innerHeight * .6)
      detail.current.scrollIntoView({ block: "start" });
  }
  return <div className="item-planner pv-shell">
    {controls}
    <RoundAdvice {...{ available, game, itemMeta, championMeta }} best={suggested}
      stats={ctx.stats} onOpenComp={ctx.onOpenComp} />
    <div className="pv-comparison">
      <section className="advisor-panel pv-directions" aria-label="Pivot Directions">
        <div className="pv-title"><h2>Compare Directions</h2><Position game={game} /></div>
        <label className="pv-current">Current Plan
          <select value={currentSig} onChange={e => { changeTarget(e.target.value); select(e.target.value); filter(""); }}>
            <option value="">Auto · Use My Board</option>
            {[...comps].sort((a,b) => a.name.localeCompare(b.name)).map(c =>
              <option key={c.sig} value={c.sig}>{c.name}</option>)}
          </select>
        </label>
        <label className="pv-filter"><Search size={16} /><input type="search" aria-label="Filter Directions"
          placeholder="Find a Comp, Carry or Trait" value={query} onChange={e => { filter(e.target.value); expand(false); }} />
          {query && <button aria-label="Clear Direction Filter" onClick={() => filter("")}><X size={15} /></button>}</label>
        <div className="pv-list">
          {lost && <p role="status" className="pv-lost">{lost.comp.name} is unavailable. {lost.missed[0]?.requirement || "No complete lineup."}</p>}
          {!preview && shortlist.map(row => <Direction key={row.comp.sig} selected={plan === row} {...{ row, choose, ctx }} />)}
          {!preview && choices.length > 3 && (all || choices.length > shortlist.length) &&
            <button className="pv-more" onClick={() => { expand(!all); select(""); }}>
              {all ? "Show Fewer" : "Show All " + choices.length + " Directions"}<ChevronDown size={14} /></button>}
          {preview && !!choices.length && <p>Add owned champions or finished items above, or search to preview a lineup.</p>}
          {!choices.length && <p>{blocked.length ? "No eligible lineup here. Check the requirements below." :
            query ? "No matching direction. Try another carry or trait." : "No ranked lineups in this sample."}</p>}
          {blocked.map(row => <Blocked row={row} key={row.comp.sig} />)}
        </div>
        <details className="pv-help"><summary>How Fit Works</summary>
          <p>Fit estimates how easily you can switch. It weighs shared champions, carry, completed items and selected augments against new purchases, level gaps, contested units and unlocks. Low HP and late stages make big jumps riskier. Fit is not a win probability.</p>
          <p>Each direction uses one ranked lineup. Loose components stay in Item Planner. Mark completed quests under Your Board to restore eligible comps.</p>
        </details>
      </section>
      <section className="advisor-panel pv-plan" ref={detail} aria-label="Transition Plan">
        {plan && !preview ? <Plan row={plan} ctx={ctx} /> :
          <div className="pv-empty"><Shuffle size={26} />
            <h2>{preview ? "Stay or Pivot?" : "No Available Direction"}</h2>
            <p>{preview ? "Enter the champions you own to see who to keep, buy and sell. Add gold for a budget check and items for transfer options."
              : "Adjust the filter or review your champion unlocks to compare a playable lineup."}</p>
          </div>}
      </section>
    </div>
  </div>;
}
