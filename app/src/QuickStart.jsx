import { EntryHover } from "./Pairings.jsx";
import React, { useMemo, useState } from "react";
import {
  ArrowRight, BarChart3, Check, ChevronRight, Coins, Crown, Pencil, RotateCcw,
  Search, Sparkles,
} from "lucide-react";
import Positioning from "./Positioning.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { COST_COLORS, num, pct } from "./table.jsx";
import { matchesSearch } from "./compRanking.js";
import { carryPath, levelPlans } from "./levelPlans.js";
import { unitGuide } from "./unitGuide.js";
import { codes } from "../../pipeline/reference/planner-set19.json";
import "./quick-start.css";

// Share the publisher's validated roster. Never truncate or export a partial team.
export function planCode(ids, set) {
  if (Number(set) !== 19 || !ids.length || ids.length > 10 || new Set(ids).size !== ids.length) return null;
  const slots = ids.map(id => codes[id]);
  if (!slots.every(n => Number.isInteger(n) && n > 0 && n <= 4095)) return null;
  return "02" + slots.map(n => n.toString(16).padStart(3, "0")).join("").padEnd(30, "0") + "TFTSet19";
}

function PlanPortrait({ id, meta, unit, carry, starred, highlight }) {
  const name = meta?.name || unit?.name || id;
  return <ChampionButton unitId={id} name={name} className="qs-champ"
      style={{ "--cost": COST_COLORS[meta?.cost] || "var(--faint)" }}>
    <span className="qs-frame" data-added={!!highlight}><ChampionIcon src={meta?.icon || unit?.icon} name={name} size={46} /></span>
    {carry ? <Crown className="qs-crown" size={13} aria-label="Damage Dealer" /> :
      starred && <span className="qs-star" title="Frequent 3-Star Finish">★★★</span>}
    <span className="qs-name">{name}</span>
  </ChampionButton>;
}

function PlanRow({ option, title, context, active, select, label, early, swapOut, swapIn }) {
  const { championMeta, byId } = context;
  return <div className="qs-option" data-active={active} data-early={early}
      onClick={e => { if (!e.target.closest("button")) select(); }}>
    <button className="qs-pick" onClick={select} aria-pressed={active} aria-label={label}>
      <span>{title}{swapOut && <small>− {swapOut}</small>}</span>
      {active ? <Check size={15} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
    </button>
    <div className="qs-roster" style={{ "--slots": option.ids.length, "--half": Math.ceil(option.ids.length / 2) }}>
      {option.ids.map(id => <PlanPortrait key={id} id={id} meta={championMeta[id]} unit={byId[id]}
        highlight={id === swapIn} carry={id === option.holder} starred={!early && byId[id]?.stars?.[3]?.pct > .5} />)}
    </div>
  </div>;
}

function Customize({ current, change, reset, championMeta }) {
  const [out, setOut] = useState(current.ids[0]);
  const [search, setSearch] = useState("");
  const outgoing = current.ids.includes(out) ? out : current.ids[0];
  const choices = Object.entries(championMeta)
    .filter(([id,u]) => !current.ids.includes(id) && u.cost > 0 && u.cost <= 7 && codes[id]
      && matchesSearch([u.name, u.role, ...(u.traits || [])].join(" "), search))
    .sort((a,b) => a[1].cost - b[1].cost || a[1].name.localeCompare(b[1].name));
  return <div className="qs-custom">
    <div className="qs-selected">
      <strong>Replace</strong>
      <select aria-label="Champion to Replace" value={outgoing} onChange={e => setOut(e.target.value)}>
        {current.ids.map(id => <option key={id} value={id}>{championMeta[id]?.name || id}</option>)}
      </select>
      <button type="button" onClick={reset}><RotateCcw size={13} /> Reset</button>
    </div>
    <label className="qs-find"><Search size={15} />
      <input placeholder="Champion, Class or Trait" aria-label="Find a Replacement" value={search}
        onChange={e => setSearch(e.target.value)} />
    </label>
    <div className="qs-choices scroll-thin">
      {choices.map(([id,u]) => <button key={id} type="button" aria-label={"Swap in " + u.name}
        onClick={() => { change(outgoing, id); setOut(id); setSearch(""); }}>
        <ChampionIcon name={u.name} src={u.icon} size={26} />
        <span>{u.name}</span><small style={{ color: COST_COLORS[u.cost] }}>{u.cost}g</small>
      </button>)}
      {!choices.length && <p>No available champions match this search.</p>}
    </div>
  </div>;
}

function PriorityItems({ carry, itemMeta }) {
  const parts = new Map();
  for (const item of carry?.items || []) {
    for (const part of itemMeta[item.id]?.recipe || []) {
      const slot = parts.get(part.id) || { ...part, uses: 0 };
      slot.uses += item.copies;
      parts.set(part.id, slot);
    }
  }
  const options = (carry?.items || []).slice(0, 3);
  const components = [...parts.values()].sort((a,b) => b.uses - a.uses).slice(0,4);
  if (!options.length) return null;
  return <div className="qs-items">
    <div><strong>{carry.name} Options</strong><span>
      {options.map(i => <ItemIcon key={i.id} size={28} itemId={i.id} name={i.name} src={i.icon} meta={itemMeta[i.id]} />)}
    </span></div>
    {!!components.length && <div title={"Based on the components in " + carry.name + "’s recorded items"}>
      <strong>Carousel Priority</strong>
      <span>{components.map((part,i) => <React.Fragment key={part.id}>
        {i > 0 && <ChevronRight size={12} />}
        <ItemIcon size={25} itemId={part.id} name={part.name} src={part.icon} meta={itemMeta[part.id]} />
      </React.Fragment>)}</span>
    </div>}
  </div>;
}

function CarryPath({ steps, championMeta }) {
  return <div className="qs-path" role="group" aria-label="Suggested Carry Path">
    {steps.map(({ id, label }, index) => {
      const { name, icon } = championMeta[id];
      return <React.Fragment key={id}>
        {index > 0 && <ArrowRight size={14} aria-hidden />}
        <ChampionButton unitId={id} name={name} className="qs-stop">
          <ChampionIcon src={icon} name={name} size={28} />
          <span><small>{label}</small><strong>{name}</strong></span>
        </ChampionButton>
      </React.Fragment>;
    })}
  </div>;
}

export default function QuickStart({ comp, view, stats, championMeta, itemMeta, traitMeta, boardCode, commonFinish,
  initialPlan, onPlan, onShowLevels, onCode }) {
  const plans = useMemo(() => levelPlans({comp, view, championMeta, itemMeta}), [comp,view,championMeta,itemMeta]);
  const [level, setLevel] = useState(initialPlan.level || view.lineup?.level);
  const [variant, setVariant] = useState(initialPlan.variant || 0);
  const [custom, setCustom] = useState(initialPlan.custom || null);
  const [editing, setEditing] = useState(false);
  const plan = plans.find(p => p.level === level) || plans.find(p => p.observed) || plans.at(-1);
  const { roster } = useMemo(() => unitGuide(view, championMeta, itemMeta), [view, championMeta, itemMeta]);
  const option = custom || plan?.variants[variant] || plan;
  const activeCode = option && !option.observed ? planCode(option.ids, stats.tft_set) : boardCode;
  React.useEffect(() => {
    onCode?.(activeCode);
    return () => onCode?.(undefined);
  }, [activeCode, onCode]);
  if (!plan) return <Positioning view={view} boardCode={boardCode} championMeta={championMeta} traitMeta={traitMeta} />;
  const current = option;
  const carry = roster.find(u => u.carry);
  const byId = Object.fromEntries(roster.map(u => [u.id,u]));
  const { ids, holder, observed } = current;
  const early = plan.level <= 6;
  const context = { championMeta, byId };
  const name = id => championMeta[id]?.name || byId[id]?.name || id;
  const counts = new Map();
  for (const id of ids) for (const trait of championMeta[id]?.traits || []) {
    counts.set(trait, (counts.get(trait) || 0) + 1);
  }
  const sharedTraits = [...counts].filter(([,n]) => n > 1).sort((a,b) => b[1]-a[1]).slice(0,5);
  const openings = plans.filter(p => p.level <= 6);
  const openingRange = openings.length > 1 ? openings[0].level + "–" + openings.at(-1).level : openings[0]?.level;
  const shown = early ? openings : plan.variants;

  const formation = { ...view, lineup: { level: plan.level, units: ids },
    carries: holder ? [{id:holder}] : [], units: early ? [] : view.units };
  const source = custom ? "Custom Lineup" : observed ? "Ranked Example" : early ? "Suggested Openers" : "Suggested Lineup";
  function choose(next, index = 0) {
    setLevel(next); setVariant(index); setCustom(null); setEditing(false);
    onPlan({level:next,variant:index});
  }
  function replace(out, incoming) {
    const next = ids.map(id => id === out ? incoming : id);
    const nextHolder = next.includes(carry?.id) ? carry.id : next.includes(holder) ? holder : null;
    const edited = { ids: next, holder: nextHolder, observed: false,
      advice: "Your lineup uses suggested positions. Copy the board to save these champions in Team Planner." };
    setCustom(edited); onPlan({level:plan.level,variant,custom:edited});
  }
  const path = !custom && !editing && holder === carry?.id && plan.level <= view.lineup?.level
    ? carryPath(plans, carry?.id) : [];
  const planTitle = custom ? "Custom Board" : path.length ? "Suggested Carry Path" : early ? "Opening Strategy" : "Next Move";
  const finish = commonFinish && (commonFinish.pct === 1 ? "All " + num(view.boards ?? comp.n) + " boards" : pct(commonFinish.pct) + " of boards")
    + " finished at Lv. " + commonFinish.level;
  return <div className="quick-start">
    <section className="qs-build" aria-label="Board Progression">
      <div className="qs-caption">
        <h4 className="section-title">{editing ? "Edit Level " + plan.level : source}</h4>
        {finish && <button onClick={onShowLevels} aria-label={"Final Level Shares. " + finish} title="View Final Levels">
          <BarChart3 size={15} aria-hidden="true" />{finish}<ChevronRight size={14} aria-hidden="true" />
        </button>}
      </div>
      <div className="qs-toolbar">
        <div className="qs-levels" role="group" aria-label="Board Level">
          {openings.length > 0 && <button onClick={() => choose(openings[0].level)} aria-pressed={early}
            aria-label={"Early Game, Lv. " + openingRange}>Lv. {openingRange}</button>}
          {plans.filter(p => p.level >= 7).map(p =>
            <button key={p.level} aria-label={"Level " + p.level} aria-pressed={p.level === plan.level}
              onClick={() => choose(p.level)}>Lv. {p.level}</button>)}
        </div>
        {Number(stats.tft_set) === 19 && Object.keys(championMeta).length > 0 &&
          <button className="qs-edit" aria-label={editing ? "Done Editing" : "Custom Board"} aria-pressed={editing}
            title={editing ? "Done Editing" : "Custom Board"} onClick={() => setEditing(!editing)}>
            {editing ? <Check size={16} aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}
            <span>{editing ? "Done" : "Custom"}</span></button>}
      </div>
      {!editing && <div className="qs-call">
        <h4><Sparkles size={14}/>{planTitle}
          {!custom && holder && holder !== carry?.id && <span>{current.compatible ? "Item Holder" : "Damage Dealer"} · {name(holder)}</span>}</h4>
        {!!path.length && <CarryPath steps={path} championMeta={championMeta} />}
        <p key={current.advice}>{current.advice}</p>
      </div>}
      {editing ? <Customize current={current} change={replace} championMeta={championMeta}
        reset={() => choose(plan.level, variant)} /> :
        <div className="qs-boards">
          {custom && <PlanRow option={current} context={context} title="Custom" label="Custom Lineup" active select={() => setEditing(true)} />}
          {shown.map((option,i) => {
            const label = early ? "Level " + option.level : option.observed ? "Ranked Example" :
              i ? "Alternative " + i : "Suggested Board";
            const swap = !early && i > 0 && option.ids.find(id => !plan.ids.includes(id));
            const drop = swap && plan.ids.find(id => !option.ids.includes(id));
            const title = early ? "Lv. " + option.level : option.observed ? "Ranked" : !i ? "Core" : swap ? "+ " + name(swap) : "Flex " + i;
            return <PlanRow key={label} label={label} swapIn={swap} swapOut={drop ? name(drop) : null} title={title} context={context} option={option} early={early}
              active={!custom && (early ? option.level === plan.level : i === variant)}
              select={() => early ? choose(option.level) : choose(plan.level,i)} />;
          })}
        </div>}
      {!!sharedTraits.length && <div className="qs-traits" aria-label="Shared Traits" aria-description="Champion counts before emblems or bonuses">
        {sharedTraits.map(([t,n]) => <EntryHover key={t} kind="traits" name={t} tabIndex={0}><b>{n}</b>{t}</EntryHover>)}
      </div>}
      {!editing && !custom && !early && !!current.drop?.length && !!current.add?.length &&
        <div className="qs-swap"><span>{current.drop.map(name).join(", ")}</span><ArrowRight size={14}/>
          <span>{current.add.map(name).join(", ")}</span></div>}
    </section>
    <div className="qs-right">
      <Positioning compact suggested={!observed} view={formation} boardCode={activeCode}
        championMeta={championMeta} traitMeta={traitMeta} />
      <div className="qs-pace">
        <h4><Coins size={14} />Suggested Levelling<span>Adjust for HP and gold</span></h4>
        <div>{plans.map(p => <button key={p.level} aria-label={"Plan Level " + p.level}
          aria-pressed={p.level === plan.level} onClick={() => choose(p.level)}>
          <b>Lv. {p.level}</b><span>{p.stage}</span>
        </button>)}</div>
      </div>
      {(!custom || ids.includes(carry?.id)) && <PriorityItems carry={carry} itemMeta={itemMeta} />}
    </div>
  </div>;
}
