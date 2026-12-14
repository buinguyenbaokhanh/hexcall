import React, { useId, useMemo, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { carryOf, slotsNeeded } from "./boardAdvice.js";
import { matchesSearch, normalize, searchTerm } from "./compRanking.js";
import { carryIdFromSig, ItemHover, ItemIcon } from "./icons.jsx";
import { componentIndex } from "./inventory.js";
import { flagLabels } from "./reviewCoach.js";
import "./match-details.css";

const flags = Object.entries(flagLabels);

function CarryItems({ comp, stats, itemMeta, championMeta, items, onChange }) {
  const [query, search] = useState("");
  const board = stats.comps?.[comp.sig] || {};
  const carry = carryOf(board) || carryIdFromSig(comp.sig);
  const label = comp.carry || stats.champion_names?.[carry] || championMeta[carry]?.name;
  const name = id => itemMeta[id]?.name || stats.item_names?.[id] || "Unknown Item";
  const icon = id => itemMeta[id]?.icon || stats.item_icons?.[id];
  const slots = items.reduce((sum, id) => sum + slotsNeeded(id, itemMeta[id]), 0);
  const term = searchTerm(query);
  // Recipes cover regular items even on smaller slices. Include reported
  // items without a recipe (such as artifacts), excluding loose components.
  const ids = useMemo(() => {
    const { components, recipes } = componentIndex(itemMeta, stats.tft_set, stats.items);
    const parts = new Set(components.map(c => c.id));
    return [...new Set([...recipes.map(r => r.id), ...Object.keys(stats.item_names || {})])]
      .filter(id => !parts.has(id) && !/Component_|EmptyBag|Consumable/i.test(id));
  }, [stats, itemMeta]);
  const frequency = id => board.item_uses?.[id]?.holders?.find(h => h.id === carry)?.n || 0;
  const choices = ids.filter(id => term ? matchesSearch(name(id), term) : frequency(id) > 0)
    .sort((a, b) => Number(normalize(name(b)) === term) - Number(normalize(name(a)) === term)
      || frequency(b) - frequency(a) || name(a).localeCompare(name(b)));
  const fits = id => slots + slotsNeeded(id, itemMeta[id]) <= 3;

  function add(id) {
    if (!id || !fits(id)) return;
    onChange([...items, id]);
    search("");
  }

  return <div className="match-items">
    <div className="match-item-title">
      <span>{label ? label + " Items" : "Carry Items"}</span>
      <small aria-live="polite">{slots} / 3 Slots</small>
    </div>
    {!!items.length && <div className="match-equipped">
      {items.map((id, i) => <button type="button" key={i} aria-label={"Remove " + name(id)}
        onClick={() => onChange(items.filter((_, j) => j !== i))}>
        <ItemIcon plain name={name(id)} src={icon(id)} size={21} />
        <span>{name(id)}</span><X size={13} aria-hidden />
      </button>)}
    </div>}
    {slots < 3 && <>
      <div className="journal-search">
        <Search size={15} aria-hidden />
        <input type="search" aria-label="Search Carry Items" placeholder="Search Finished Items"
          autoComplete="off" value={query} onChange={e => search(e.target.value)}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              if (term) add(choices[0]);
            }
            if (e.key === "Escape") search("");
          }} />
      </div>
      {!term && !!choices.length && <small>Common on {label || "this carry"}</small>}
      {term && !choices.length && <small role="status">No matching items.</small>}
      <div className="match-options scroll-thin" key={term}>
        {(term ? choices : choices.slice(0, 3)).map(id =>
          <ItemHover as="button" type="button" key={id} itemId={id} meta={itemMeta[id]}
            name={name(id)} src={icon(id)} tap={false} disabled={!fits(id)}
            aria-label={"Add " + name(id)} onClick={() => add(id)}>
            <ItemIcon plain name={name(id)} src={icon(id)} size={22} /><span>{name(id)}</span>
            {fits(id) ? <Plus size={14} aria-hidden /> : <small>Needs 3 Slots</small>}
          </ItemHover>)}
      </div>
    </>}
  </div>;
}

export default function MatchDetails({ comp, stats, itemMeta = {}, championMeta = {}, details = {}, onChange, initiallyOpen = false }) {
  const { level, gold, stars, items = [], flags: selected = [] } = details;
  const count = [level, gold, stars].filter(n => n != null).length + items.length + selected.length;
  const [open, show] = useState(initiallyOpen || count > 0);
  const panel = useId();

  function field(key, value) {
    const next = { ...details };
    if (value === "" || value?.length === 0) delete next[key];
    else next[key] = Array.isArray(value) ? value : Number(value);
    onChange(next);
  }

  return <div className="match-details">
    <button className="match-toggle" type="button" aria-label="Match Details" aria-expanded={open}
      aria-controls={panel} onClick={() => show(!open)}>
      Match Details <small>{count ? count + " Added" : "Optional"}</small><ChevronDown size={15} aria-hidden />
    </button>
    <div id={panel} hidden={!open}>
      <div className="match-numbers">
        <label>Final Level
          <select value={level ?? ""} onChange={e => field("level", e.target.value)}>
            <option value="">—</option>
            {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>Gold Left
          <input type="number" inputMode="numeric" min="0" max="999" placeholder="—" value={gold ?? ""}
            onChange={e => { if (e.target.validity.valid) field("gold", e.target.value); }} />
        </label>
        <label>Carry Stars
          <select value={stars ?? ""} onChange={e => field("stars", e.target.value)}>
            <option value="">—</option>
            {[1, 2, 3, 4].map(n => <option value={n} key={n}>{n} ★</option>)}
          </select>
        </label>
      </div>
      <fieldset>
        <legend>What Was Difficult?</legend>
        <div className="match-flags">
          {flags.map(([id, text]) => {
            const active = selected.includes(id);
            return <button key={id} type="button" aria-pressed={active}
              onClick={() => field("flags", active ? selected.filter(f => f !== id) : [...selected, id])}>
              {active ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}{text}
            </button>;
          })}
        </div>
      </fieldset>
      {open && <CarryItems {...{ comp, stats, items, itemMeta, championMeta }} onChange={ids => field("items", ids)} />}
    </div>
  </div>;
}
