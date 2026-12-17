import LineupTraits from "./LineupTraits.jsx";
import React, { useMemo, useState } from "react";
import {
  ArrowDown, ArrowRight, ArrowRightLeft, BarChart3, Check, ChevronDown, ChevronRight, Coins, Hammer, Pencil, RotateCcw,
  LockKeyhole, Search, Sparkles,
} from "lucide-react";
import Positioning from "./Positioning.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { componentName } from "./inventory.js";
import { quickStartItems } from "./quickStartItems.js";
import { ChampionIcon, ItemHover, ItemIcon } from "./icons.jsx";
import { COST_COLORS, num } from "./table.jsx";
import { levelPercent } from "./compEvidence.js";
import { matchesSearch } from "./compRanking.js";
import { carryPath } from "./levelPlans.js";
import UnlockPlan from "./UnlockPlan.jsx";
import { BARON, SONA, SMEECH, boardUnlocks, collabSetup, unlockFor } from "./unlocks.js";
import { setupInfo } from "./unlockSetups.js";
import { confirmedCollab } from "./collabGroups.js";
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

function Customize({ current, level, change, reset, championMeta }) {
  const [out, setOut] = useState(current.ids[0]);
  const [search, setSearch] = useState("");
  const [makingRoom, setMakingRoom] = useState(false);
  const spare = current.ids.length + Number(current.ids.includes(BARON)) < level;
  const outgoing = current.ids.includes(out) || (spare && !out) ? out : current.ids[0];
  function swap(id, extra) {
    if (id === BARON && !spare && !extra) {
      setMakingRoom(true);
      return;
    }
    change(outgoing, id, extra);
    setMakingRoom(false);
    setOut(outgoing === BARON ? "" : id);
    setSearch("");
  }
  const choices = Object.entries(championMeta)
    .filter(([id,u]) => !current.ids.includes(id) && u.cost > 0 && u.cost <= 7 && codes[id]
      && (id !== BARON || outgoing)
      && !current.ids.some(other => other !== outgoing && championMeta[other]?.name === u.name)
      && matchesSearch([unlockFor(id)?.name || u.name, u.role, ...(u.traits || [])].join(" "), search))
    .sort((a,b) => a[1].cost - b[1].cost || a[1].name.localeCompare(b[1].name));
  return <div className="qs-custom">
    <div className="qs-selected">
      <strong>Replace</strong>
      <select aria-label="Champion to Replace" value={outgoing} onChange={e => { setOut(e.target.value); setMakingRoom(false); }}>
        {spare && <option value="">Empty Slot</option>}
        {current.ids.map(id => <option key={id} value={id}>{championMeta[id]?.name || id}</option>)}
      </select>
      <button type="button" onClick={reset}><RotateCcw size={13} /> Reset</button>
    </div>
    {makingRoom ? <div className="qs-selected">
      <p>Baron Nashor takes 2 slots. {unlockFor(BARON).requirement}</p>
      <select aria-label="Second Champion to Remove" value="" onChange={e => swap(BARON, e.target.value)}>
        <option disabled value="">Choose Second Unit</option>
        {current.ids.filter(id => id !== outgoing).map(id =>
          <option key={id} value={id}>{championMeta[id]?.name || id}</option>)}
      </select>
      <button type="button" onClick={() => setMakingRoom(false)}>Cancel</button>
    </div> : <>
    <label className="qs-find"><Search size={15} />
      <input placeholder="Champion, Class or Trait" aria-label="Find a Replacement" value={search}
        onChange={e => setSearch(e.target.value)} />
    </label>
    <div className="qs-choices scroll-thin">
      {choices.map(([id,u]) => <button key={id} type="button" aria-label={"Swap in " + (unlockFor(id)?.name || u.name)}
        aria-description={unlockFor(id)?.requirement}
        onClick={() => swap(id)}>
        <ChampionIcon name={u.name} src={u.icon} size={26} />
        <span>{unlockFor(id)?.name || u.name}</span>
        {unlockFor(id) && <LockKeyhole size={12} aria-hidden />}
        <small style={{ color: COST_COLORS[u.cost] }}>{u.cost}g</small>
      </button>)}
      {!choices.length && <p>No available champions match this search.</p>}
    </div>
    </>}
  </div>;
}

function ItemChoice({ item, meta, component = false }) {
  return <ItemHover className="item-hover qs-item" as="button" type="button"
      aria-label={item.name} itemId={item.id} name={item.name} src={item.icon} meta={meta}>
    <ItemIcon plain size={component ? 23 : 32} src={item.icon} name={item.name} />
    <span>{component ? componentName(item) : item.name}</span>
  </ItemHover>;
}

function PriorityItems({ roster, ids, carry, itemMeta, jumpToBoard }) {
  const { holders, components } = quickStartItems(roster, ids, carry, itemMeta);
  if (!holders.length) return null;
  return <section className="qs-items" aria-label="Item Priorities">
    <div className="qs-priority-title">
      <h4><Hammer size={16} aria-hidden />Item Priorities</h4>
      <small>Most Equipped</small>
      <button type="button" aria-label="Jump to Board" onClick={jumpToBoard}>Board<ArrowDown size={14} aria-hidden /></button>
    </div>
    {holders.map(unit => <div className="qs-loadout" key={unit.id} role="group" aria-label={unit.name + " Item Options"}>
      <ChampionButton className="qs-owner" data-role={unit === carry ? "carry" : "tank"} unitId={unit.id} name={unit.name}>
        <ChampionIcon name={unit.name} src={unit.icon} size={34} />
        <span><small>{unit === carry ? (ids.includes(unit.id) ? "Carry" : "Final Carry") : "Tank"}</small>{unit.name}</span>
      </ChampionButton>
      {unit.items.slice(0, 3).map(item =>
        <ItemChoice key={item.id} item={item} meta={itemMeta[item.id]} />)}
    </div>)}
    {!!components.length && <div className="qs-components" role="group" aria-label={carry.name + " Carousel Priority"}>
      <strong>Carousel Priority <span>for {carry.name}</span></strong>
      <div>{components.map((part, i) => <React.Fragment key={part.id}>
        {i > 0 && <ChevronRight size={12} aria-hidden />}
        <ItemChoice component item={part} meta={itemMeta[part.id]} />
      </React.Fragment>)}</div>
    </div>}
  </section>;
}

// Alternatives in levelPlans replace a single flex slot. Compare to the
// baseline at this level, never to the previous level's add/drop list.
function FlexSwaps({ plan, variant, choose, championMeta, name }) {
  function portrait(id) {
    return <span><ChampionIcon src={championMeta[id]?.icon} name={name(id)} size={26} />{name(id)}</span>;
  }
  return <div className="qs-swaps" role="group" aria-label="Lineup Alternatives">
    {plan.variants.slice(1).map((option, i) => {
      const incoming = option.ids.find(id => !plan.ids.includes(id));
      const outgoing = plan.ids.find(id => !option.ids.includes(id));
      const active = variant === i + 1;
      return <button key={i} type="button" className="qs-swap" aria-pressed={active}
          aria-label={"Swap " + name(outgoing) + " for " + name(incoming)}
          onClick={() => choose(plan.level, active ? 0 : i + 1, true)}>
        {portrait(outgoing)}<ArrowRight size={15} aria-hidden />{portrait(incoming)}
        <span>{active ? <><RotateCcw size={13} aria-hidden />Undo</> : "Try"}</span>
      </button>;
    })}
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
  plans, plan, option, selection, onPlan, onShowLevels, onCode }) {
  const { variant = 0, custom } = selection;
  const [editing, setEditing] = useState(false);
  const [swaps, showSwaps] = useState(!!variant && !custom);
  const [trait, inspect] = useState(null);
  const board = React.useRef(null);
  const afterPreview = React.useRef(false);
  function jumpToBoard() {
    const target = board.current;
    target.focus({ preventScroll: true });
    const tools = target.closest(".comp-browser")?.querySelector(".comp-tools");
    if (tools && getComputedStyle(tools).position === "sticky") {
      const top = parseFloat(getComputedStyle(tools).top) + tools.offsetHeight + 8;
      window.scrollBy({ top: target.getBoundingClientRect().top - top, behavior: "instant" });
    } else target.scrollIntoView({ block: "start" });
  }
  // In the stacked layout the item and advice rows above the controls
  // change height. Anchor only the control the player just interacted with.
  const anchor = React.useRef(null);
  function rememberPosition(event) {
    const column = event.currentTarget;
    if (column.clientWidth !== column.parentElement.clientWidth) return;
    const node = event.target.closest(".qs-pace button, .qs-swap, .qs-toolbar button, .qs-choices");
    if (node) anchor.current = { node, y: node.getBoundingClientRect().top };
  }
  React.useLayoutEffect(() => {
    if (afterPreview.current && board.current) {
      afterPreview.current = false;
      jumpToBoard();
      return;
    }
    const previous = anchor.current;
    anchor.current = null;
    if (!previous?.node.isConnected) return;
    const scroll = previous.node.closest(".dialog-body") || window;
    const top = previous.node.getBoundingClientRect().top - previous.y;
    if (Math.abs(top) > .5) scroll.scrollBy({ top, behavior: "instant" });
  });
  const { itemRoster: roster } = useMemo(() => unitGuide(view, championMeta, itemMeta), [view, championMeta, itemMeta]);
  const activeCode = option && !option.observed ? planCode(option.ids, stats.tft_set) : boardCode;
  React.useEffect(() => {
    onCode?.(activeCode);
    return () => onCode?.(undefined);
  }, [activeCode, onCode]);
  if (!plan) return <>
    <UnlockPlan ids={view.lineup?.units || []} target={[]} carry={view.carries?.[0]?.id}
      level={view.lineup?.level} championMeta={championMeta} />
    <Positioning view={view} boardCode={boardCode} championMeta={championMeta} traitMeta={traitMeta} />
  </>;
  const current = option;
  const carry = roster.find(u => u.carry);
  const byId = Object.fromEntries(roster.map(u => [u.id,u]));
  const { ids, holder, observed } = current;
  const setup = selection.setup;
  const target = setup ? selection.returnIds : !custom && plan.level < view.lineup?.level ? view.lineup.units : [];
  const prep = setupInfo(setup);
  const collab = setup === SONA ? confirmedCollab(ids) : null;
  // Collab tags belong only to the selected lobby. Leave the shared database intact.
  const boardMeta = collab ? { ...championMeta } : championMeta;
  for (const id of collab?.members || []) {
    const unit = championMeta[id];
    if (unit) boardMeta[id] = { ...unit, traits: [...(unit.traits || []), "Collab"] };
  }
  const collabLevels = setup === SONA ? plans.map(p => ({
    level: p.level, team: collabSetup(ids.slice(0, 3), p.level, p.ids, championMeta, target.includes("DA_Alune19")),
  })).filter(p => p.team) : [];
  const carryId = view.carries?.[0]?.id || carry?.id;
  const early = plan.level <= 6;
  const name = id => championMeta[id]?.name || byId[id]?.name || id;
  const formation = { ...view, lineup: { level: plan.level, units: ids },
    carries: holder ? [{id:holder}] : [], units: early || setup ? [] : view.units };
  const source = setup === SONA ? "Collab Setup" : setup === SMEECH ? "9-Trait Setup" :
    prep ? unlockFor(setup).name + " Setup" :
    custom ? "Custom Board" : observed ? "Ranked Example" : early ? "Suggested Opener" : "Suggested Board";
  function choose(next, index = 0, keepSwaps = false) {
    setEditing(false); showSwaps(keepSwaps);
    onPlan({level:next,variant:index});
  }
  function replace(out, incoming, extra) {
    const next = out ? ids.filter(id => id !== extra).map(id => id === out ? incoming : id) : [...ids, incoming];
    const nextHolder = next.includes(carry?.id) ? carry.id : next.includes(holder) ? holder : null;
    const edited = { ids: next, holder: nextHolder, observed: false,
      advice: "Copy this board to save your champions in Team Planner." };
    onPlan({level:plan.level,variant,custom:edited});
  }
  function preview(id, next, jump = true) {
    const original = selection.restore || selection;
    const goal = selection.returnIds || [...new Set([...target, ...ids])];
    const advice = id === SONA
      ? "Use the trio until Sona’s quest reaches 20/20. You can replace them while saving for level 10."
      : setupInfo(id).instruction;
    const nextHolder = id === SONA && ["DA_19_Ahri", "DA_Neeko19", "DA_Malzahar19"].find(key => next.includes(key));
    setEditing(false);
    showSwaps(false);
    afterPreview.current = jump;
    onPlan({ level:next.length, setup:id, restore:original, returnIds:goal,
      custom:{ ids:next, observed:false, holder:nextHolder || null, advice } });
  }
  function restore() {
    afterPreview.current = true;
    onPlan(selection.restore);
  }
  const path = !custom && holder === carry?.id && plan.level <= view.lineup?.level
    ? carryPath(plans, carry?.id) : [];
  const planTitle = custom ? "Custom Lineup" : path.length ? "Suggested Carry Path" : early ? "Opening Strategy" : "Next Move";
  const finish = commonFinish && (commonFinish.all ? "All " + num(view.boards ?? comp.n) + " boards" : levelPercent(commonFinish.pct) + " of boards")
    + " finished at Lv. " + commonFinish.level;
  const canSwap = !editing && !custom && !early && plan.variants.length > 1;
  const canEdit = !setup && Number(stats.tft_set) === 19 && Object.keys(championMeta).length > 0;
  const traitLabel = editing || custom ? "Custom Lineup Traits" : observed ? "Ranked Lineup Traits" : "Level " + plan.level + " Traits";
  return <div className="quick-start">
    <section className="qs-build" aria-label="Board Progression" onClickCapture={rememberPosition}>
      {!setup && <PriorityItems roster={roster} ids={ids} carry={!custom || ids.includes(carry?.id) ? carry : null}
        itemMeta={itemMeta} jumpToBoard={jumpToBoard} />}
      <UnlockPlan ids={ids} target={target} carry={carryId} level={plan.level} championMeta={championMeta}
        setup={setup} preview={preview} restore={restore} plans={plans} />
      {!setup && <div className="qs-call">
        <h4><Sparkles size={14} aria-hidden />{planTitle}
          {!custom && holder && holder !== carry?.id && <span>{current.compatible ? "Item Holder" : "Damage Dealer"} · {name(holder)}</span>}</h4>
        {!!path.length && <CarryPath steps={path} championMeta={championMeta} />}
        <p key={current.advice}>{current.advice}</p>
        {!custom && !observed && !!current.add?.length && plans.some(p => p.level === plan.level - 1) &&
          <div className="qs-changes">
            <span>From Lv. {plan.level - 1}</span>
            <strong>{boardUnlocks(current.add).length ? "Add once unlocked" : "Add"} {current.add.map(name).join(", ")}</strong>
            {!!current.drop?.length && <span>Drop {current.drop.map(name).join(", ")}</span>}
          </div>}
      </div>}
      {!setup && <div className="qs-pace">
        <h4><Coins size={15} aria-hidden />Suggested Levelling<span>Adjust for HP and gold</span></h4>
        <div role="group" aria-label="Board Level">{plans.map(p =>
          <button key={p.level} type="button" aria-label={"Level " + p.level}
              aria-description={"Suggested timing " + p.stage} aria-pressed={p.level === plan.level}
              onClick={() => choose(p.level)}>
            <b>Lv. {p.level}</b><span>{p.stage}</span>
          </button>)}</div>
      </div>}
      {finish && !setup && <div className="qs-caption">
        <button type="button" onClick={onShowLevels} aria-label={"Final Level Shares. " + finish} title="View Final Levels">
          <BarChart3 size={15} aria-hidden />{finish}<ChevronRight size={14} aria-hidden />
        </button>
      </div>}
      {!setup && <div className="qs-toolbar">
        <h4 className="qs-board-source">{editing ? "Edit Level " + plan.level : source}</h4>
        {canSwap && <button type="button" aria-expanded={swaps} aria-label="Flex Swaps"
           onClick={() => showSwaps(!swaps)}>
          <ArrowRightLeft size={14} aria-hidden />Flex Swaps
          <ChevronDown size={14} aria-hidden />
        </button>}
        {canEdit && <button type="button" aria-label={editing ? "Done Editing" : "Custom Board"} aria-pressed={editing}
            onClick={() => { setEditing(!editing); showSwaps(false); }}>
          {editing ? <Check size={16} aria-hidden /> : <Pencil size={14} aria-hidden />}
          {editing ? "Done" : "Custom"}</button>}
      </div>}
      {canSwap && swaps && <FlexSwaps {...{ plan, variant, choose, championMeta, name }} />}
      {editing && <Customize current={current} level={plan.level} change={replace} championMeta={championMeta}
        reset={() => choose(plan.level, variant)} />}
    </section>
    <div className="qs-right" ref={board} tabIndex={-1}>
      {setup && <div className="unlock-return"><strong>{source} · Temporary</strong>
        <button type="button" onClick={restore}><RotateCcw size={14} aria-hidden />Restore Board</button></div>}
      {collabLevels.length > 1 && <div className="qs-pace unlock-levels">
        <div role="group" aria-label="Collab Board Level">
          {collabLevels.map(({ level, team }) => <button type="button" key={level}
            aria-label={"Collab Level " + level} aria-pressed={plan.level === level}
            onClick={() => preview(SONA, team, false)}>Lv. {level}</button>)}
        </div>
      </div>}
      <Positioning compact suggested={!observed} view={formation} boardCode={activeCode} setup={setup}
        championMeta={boardMeta} traitMeta={traitMeta} highlightedTrait={trait} />
      {setup && <div className="unlock-reminder" role="status">
        {setup === SONA && <p className="unlock-trio">Your Collab trio · {ids.slice(0, 3).map(name).join(", ")}</p>}
        {collab?.members.length > 3 && <p>Also in Collab · {collab.members.slice(3).map(name).join(", ")}</p>}
        {collab?.ambiguous && <p>Two groups match. Check the other tags in your lobby. Only confirmed members are highlighted.</p>}
        {prep && <p className="unlock-trio">{prep.core.map(name).join(" · ")}</p>}
        <p>{current.advice}</p>
        {setup === SONA && plan.level >= 7 && target.includes("DA_Alune19") &&
          <p>For Alune, field Sett, K’Sante, Neeko and Malzahar together at level 7 or higher.</p>}
        {prep && <strong>{unlockFor(setup).name} · {unlockFor(setup).requirement}</strong>}
      </div>}
      <LineupTraits sample={view} ids={ids} championMeta={boardMeta} traitMeta={traitMeta}
        includeHeartsteel={setup === SMEECH} mainTrait={collab ? "Collab" : comp.main_trait?.name} label={traitLabel} onInspect={inspect} />
    </div>
  </div>;
}
