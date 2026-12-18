import ActionButton from "./ActionButton.jsx";
import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Crosshair, Hammer, LayoutGrid, LockKeyhole, PackageOpen, Pin, PinOff } from "lucide-react";
import Dialog from "./Dialog.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { ChampionIcon, ItemButton } from "./icons.jsx";
import { CompName } from "./CompLabels.jsx";
import RankedBoard from "./RankedBoard.jsx";
import RankedInventory from "./RankedInventory.jsx";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { buildUnlocks } from "./boardAdvice.js";
import { sampleEvidence } from "./compEvidence.js";
import { itemStatus, rankedPlan } from "./rankedPlan.js";
import "./ranked.css";

// A display preference is durable. A specific match target lives alongside
// the inventory in this tab, separately from bookmarks and Advisor browsing.
export function useRankedMode(scope) {
  const [enabled, setEnabled] = useState(() => {
    try { return (localStorage.getItem("hexcall:ranked") ?? localStorage.getItem("hexcall:compact")) === "1"; }
    catch { return false; }
  });
  const key = "hexcall:target:" + scope;
  const initial = useMemo(() => {
    try { return sessionStorage.getItem(key) || ""; }
    catch { return ""; }
  }, [key]);
  const [pins, setPins] = useState({});
  const pinned = pins[key] ?? initial;
  const [preview, setPreview] = useState("");
  function toggle() {
    setEnabled(!enabled);
    try { localStorage.setItem("hexcall:ranked", enabled ? "0" : "1"); } catch { /* current tab only */ }
  }
  function pin(sig) {
    const next = sig === pinned ? "" : sig;
    setPins(prev => ({ ...prev, [key]: next }));
    try {
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    } catch { /* keep the in-memory target */ }
  }
  return { enabled, toggle, pinned, pin, preview, setPreview };
}

export function PinTarget({ ranked, sig, name, compact = false }) {
  const active = ranked.pinned === sig;
  const label = active ? "Unpin" : "Pin";
  const Icon = active ? PinOff : Pin;
  return <ActionButton className="rk-pin" data-compact={compact} type="button"
      aria-label={label + " " + name} aria-pressed={active} onClick={() => ranked.pin(sig)}>
    <Icon size={15} aria-hidden />{!compact && <span>{active ? "Pinned" : "Pin"}</span>}
  </ActionButton>;
}

function Options({ holder, inventory }) {
  return <div className="rk-choices" role="group" aria-label={holder.name + " Item Priorities"}>
    {holder.items.slice(0, 3).map(item => {
      const status = itemStatus(item, inventory);
      return <span className="rk-item" key={item.id} data-status={status} title={status || undefined}>
        <ItemButton itemId={item.id} name={item.name} src={item.icon} meta={item.meta} size={30}
          aria-description={status || undefined} />
        {status === "Built" && <Check size={13} aria-hidden />}
      </span>;
    })}
  </div>;
}

function ItemPriorities({ plan, inventory, itemMeta }) {
  const items = plan.holders.flatMap(u => u.items.slice(0, 3));
  const ready = items.find(item => itemStatus(item, inventory) === "Ready");
  const close = items.find(item => itemStatus(item, inventory).startsWith("Needs "));
  return <section className="rk-priorities" aria-label="Item Priorities">
    <div className="rk-section-heading"><h3>Item Priorities</h3><small>Most Equipped</small></div>
    {plan.holders.map(holder => <div className="rk-holder" key={holder.id}>
      <ChampionButton unitId={holder.id} name={holder.name} className="rk-owner">
        <ChampionIcon src={holder.icon} name={holder.name} size={30} />
        <span><small>{holder.carry ? "Carry" : "Tank"}</small>{holder.name}</span>
      </ChampionButton>
      <Options {...{ holder, inventory }} />
    </div>)}
    {!items.length ? <p>No item holders reported for this lineup.</p> :
      ready ? <p className="rk-ready" role="status"><Hammer size={14} aria-hidden />Ready to build · {ready.name}</p> :
      close ? <p className="rk-next" role="status">{close.name} · {itemStatus(close, inventory)}</p> :
      !!plan.components.length && <div className="rk-carousel" role="group" aria-label="Carousel Priority">
        <span>Carousel</span>
        {plan.components.map((part, i) => <React.Fragment key={part.id}>
          {i > 0 && <ChevronRight size={11} aria-hidden />}
          <ItemButton itemId={part.id} name={part.name} src={part.icon} meta={itemMeta[part.id]} size={22} />
        </React.Fragment>)}
      </div>}
  </section>;
}

function Target({ plan, ranked, open, unlocks, warning, showUnlocks }) {
  if (!plan) return <div className="rk-target rk-empty">
    {ranked.pinned ? <><p>Pinned comp unavailable in this sample.</p>
      <button type="button" onClick={() => ranked.pin("")}>Unpin</button></> :
      <a href="#/comps" onClick={open}>Choose a comp to pin <ArrowUpRight size={14} /></a>}
  </div>;
  const evidence = sampleEvidence(plan.comp);
  const status = warning?.reason === "conflict" ? "Unavailable" : "Missed Unlock";
  return <div className="rk-target">
    <button type="button" className="rk-title" onClick={() => open(plan)} aria-label={"Open guide for " + plan.name}
      aria-description={warning && status + " · " + warning.name + ". " + warning.requirement}>
      {warning ? <small className="rk-unavailable" title={warning.requirement}>
        <LockKeyhole size={13} aria-hidden />{status} · {warning.name}
      </small> : <small><Crosshair size={13} />{ranked.pinned ? "Pinned Target" : "Preview"}
        {evidence.label && <span title={evidence.caution}>{evidence.label}</span>}
      </small>}
      <strong><CompName comp={plan.comp} name={plan.name} /><ArrowUpRight size={13} aria-hidden /></strong>
    </button>
    {showUnlocks && !!unlocks?.length && <ActionButton className="rk-unlocks" aria-haspopup="dialog"
      aria-label={"Show unlocks for " + plan.name} onClick={showUnlocks}>
      <LockKeyhole size={14} aria-hidden />{unlocks.length}
    </ActionButton>}
    <PinTarget ranked={ranked} sig={plan.sig} name={plan.name} />
  </div>;
}

function Desk({ plan, ranked, inventory, stats, itemMeta, championMeta, open, close, panel, unlocks, warning, mirrored, onMirror }) {
  const board = plan && !warning && <RankedBoard key={plan.sig} board={plan.board} championMeta={championMeta}
    sampled={!!plan.comp.lineup_ids?.length} {...{ mirrored, onMirror }} />;
  return <div className="rk-desk">
    <div className="rk-reference">
      <Target {...{ plan, ranked, open, unlocks, warning }} />
      {plan && !warning && <ItemPriorities {...{ plan, inventory, itemMeta }} />}
    </div>
    <BuildUnlocks rules={unlocks} expanded={!!warning || panel === "unlocks"} />
    {panel === "board" && board}
    <RankedInventory {...{ inventory, stats, itemMeta }} targetSig={plan && ranked.pinned} onNavigate={close} />
    {panel !== "board" && board}
  </div>;
}

const desktop = window.matchMedia("(min-width: 1060px)");
export default function RankedMode({ ranked, inventory, game, stats, itemMeta, championMeta, listing, onOpenComp }) {
  const [wide, setWide] = useState(desktop.matches);
  const [panel, setPanel] = useState("");
  const [mirror, setMirror] = useState(null);
  useEffect(() => {
    const resize = () => { setWide(desktop.matches); setPanel(""); };
    desktop.addEventListener("change", resize);
    return () => desktop.removeEventListener("change", resize);
  }, []);
  const sig = ranked.pinned || (listing ? ranked.preview : inventory.view.compare);
  const plan = useMemo(() => rankedPlan(stats, sig, championMeta, itemMeta), [stats, sig, championMeta, itemMeta]);
  function close() { setPanel(""); }
  function open(target) {
    close();
    if (target?.sig) onOpenComp({ sig: target.sig, name: target.name });
  }
  // Keep the pin as a reference, but stop directing the player to spend
  // components or pursue other quests for a lineup they can no longer field.
  const rules = plan ? buildUnlocks(plan.comp, game, plan.holders.map(h => h.id)) : [];
  const missed = rules.filter(rule => rule.blocked || rule.expired);
  const warning = missed[0];
  const unlocks = warning ? missed : rules;
  const desk = <Desk {...{ ranked, plan, inventory, stats, itemMeta, championMeta, open, close, panel, unlocks, warning }}
    mirrored={mirror === sig} onMirror={() => setMirror(mirror === sig ? null : sig)} />;
  if (wide && listing) return <aside className="rk-side scroll-thin" aria-label="Ranked Mode">{desk}</aside>;
  const primary = !warning && plan?.holders[0];
  const held = Object.values(inventory.have).reduce((sum, n) => sum + n, 0);
  return <>
    <aside className="rk-strip" aria-label="Ranked Mode">
      <Target {...{ plan, ranked, open, unlocks, warning }} showUnlocks={() => setPanel("unlocks")} />
      <div className="rk-shortcuts">
        {primary && <Options holder={primary} inventory={inventory} />}
        <div className="rk-actions">
          <button aria-haspopup="dialog" type="button" onClick={() => setPanel("inventory")}>
            <PackageOpen size={16} />Components <b>{held}</b>
          </button>
          {plan && !warning && <button type="button" aria-haspopup="dialog" onClick={() => setPanel("board")}>
            <LayoutGrid size={15} />Board
          </button>}
        </div>
      </div>
    </aside>
    {panel && <Dialog title="Ranked Mode" onClose={close}>{desk}</Dialog>}
  </>;
}
