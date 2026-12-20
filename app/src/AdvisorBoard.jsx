import React, { useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Coins, Heart, LayoutGrid, Plus, Search, X } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { matchesSearch, normalize, searchTerm } from "./compRanking.js";
import ChampionUnlocks from "./ChampionUnlocks.jsx";
import { unlockFor, SERAPHINE } from "./unlocks.js";
import { buildUnlocks, emptyGame, finishContext, hasGame, lineup, nextMove, otherAkali, pastDeadline, questCounters, unlockState } from "./boardAdvice.js";
import "./board-details.css";

function read(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) || {}; }
  catch { return {}; }
}

const forms = { winning: "Winning", close: "Close", losing: "Losing" };
const tier = count => count >= 9 ? 3 : count >= 3 ? 2 : 1;

// A player's star selection alone doesn't tell us how many spare copies
// they have. Never keep a sold unit's progress in a restored draft.
function progress(owned, source) {
  const keep = (values, max) => Object.fromEntries(owned
    .filter(id => Number.isInteger(values?.[id]) && values[id] >= 1 && values[id] <= max)
    .map(id => [id, values[id]]));
  const copies = keep(source.copies, 9);
  const stars = keep(source.stars, 3);
  for (const [id, count] of Object.entries(copies)) stars[id] = tier(count);
  return { stars, copies };
}

export function useGame(storageKey, { items, replaceItems }) {
  const key = storageKey + ":game";
  // The set is resolved asynchronously. Keep session state separate per set.
  const initial = useMemo(() => {
    // Restore pre-tracker drafts without losing stage, budget or champions.
    const previous = read(key);
    const valid = {};
    for (const [field, fallback] of Object.entries(emptyGame)) {
      if (field === "items" || field === "stars" || field === "copies") continue;
      const value = previous[field];
      if (!Array.isArray(fallback)) valid[field] = typeof value === "string" ? value : fallback;
      else {
        const quests = field === "unlocked" || field === "missed";
        valid[field] = Array.isArray(value)
          ? value.filter(id => typeof id === "string" && (!quests || unlockFor(id))) : [];
      }
    }
    for (const { field, goal } of Object.values(questCounters)) {
      if (!/^\d+$/.test(valid[field]) || Number(valid[field]) > goal) valid[field] = "";
    }
    if (!Object.hasOwn(forms, valid.form)) valid.form = "";
    if (!/^\d{1,2}$/.test(valid.removers)) valid.removers = "";
    if (!valid.level || !/^\d{1,3}$/.test(valid.xpLeft)) valid.xpLeft = "";
    return { ...valid, ...progress(valid.owned, previous) };
  }, [key]);
  const [boards, set] = useState({});
  const board = boards[key] || initial;
  const game = useMemo(() => ({ ...board, items }), [board, items]);
  const change = ({ items: nextItems, ...update }, resetItems = false) => {
    if (nextItems) replaceItems(nextItems, resetItems);
    if (!Object.keys(update).length) return;
    const next = { ...board, ...update };
    delete next.items;
    if (update.owned) {
      next.missed = next.missed.filter(id => !next.owned.includes(id));
      next.unlocked = next.unlocked.filter(id => !next.owned.includes(otherAkali(id)));
      Object.assign(next, progress(next.owned, next));
    }
    set(boards => ({ ...boards, [key]: next }));
    try {
      if (hasGame(next)) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* The draft still works without storage. */ }
  };
  return { game, change };
}

function PickField({ label, name, entries, game, change }) {
  const [query, set] = useState("");
  const [open, show] = useState(false);
  const [index, highlight] = useState(0);
  const input = useRef(null);
  const selected = game[name];
  const isItem = name === "items";
  const term = searchTerm(query);
  const options = entries.filter(e => (isItem || !selected.includes(e.id))
    && matchesSearch(e.name, query))
    .sort((a, b) => Number(normalize(b.name).startsWith(term)) - Number(normalize(a.name).startsWith(term)))
    .slice(0, 8);
  function choose(entry) {
    if (!entry) return;
    const replace = name === "owned" && otherAkali(entry.id);
    change({ [name]: [...selected.filter(id => id !== replace), entry.id] });
    highlight(0);
    set("");
    show(false);
    input.current.blur();
  }
  return <div className="ad-field" onBlur={(e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) show(false);
  }}>
    <label htmlFor={"ad-" + name}>{label}</label>
    <div className="ad-input">
      <Search size={14} />
      <input id={"ad-" + name} ref={input} placeholder={isItem ? "Item or component" : "Champion name"}
        autoComplete="off" value={query} role="combobox" aria-expanded={open}
        aria-controls={"options-" + name} aria-autocomplete="list"
        aria-activedescendant={open && options[index] ? name + "-" + index : undefined}
        onFocus={() => show(true)} onClick={() => show(true)}
        onChange={(e) => { set(e.target.value); highlight(0); show(true); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") { set(""); highlight(0); show(false); }
          if (e.key === "Enter" && open) { e.preventDefault(); choose(options[index]); }
          if (options.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            const next = open ? (index + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length : 0;
            highlight(next);
            show(true);
            document.getElementById(name + "-" + next)?.scrollIntoView({ block: "nearest" });
          }
        }} />
    </div>
    {open && <div className="ad-suggestions scroll-thin" id={"options-" + name} role="listbox" aria-label={label}>
      {options.map((e, i) => <button key={e.id} id={name + "-" + i} type="button" tabIndex={-1}
        role="option" aria-label={e.name} aria-selected={i === index}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(e)}>
        {isItem ? <ItemIcon meta={e.meta} src={e.icon} name={e.name} size={22} /> : <ChampionIcon src={e.icon} name={e.name} size={22} />}
        {e.name} <Plus size={13} />
      </button>)}
      {!options.length && <small>No matches</small>}
    </div>}
    {selected.length > 0 && <div className="ad-tokens">
      {selected.map((id, i) => {
        const entry = entries.find(e => e.id === id);
        const text = entry?.name || id;
        return <button key={id + i} aria-label={`Remove ${text} from ${label}`} type="button"
          onClick={() => change({ [name]: selected.filter((_, j) => j !== i) })}>
          {isItem ? <ItemIcon meta={entry?.meta} src={entry?.icon} name={text} size={19} /> : <ChampionIcon src={entry?.icon} name={text} size={19} />}
          {text} <X size={12} />
        </button>;
      })}
    </div>}
  </div>;
}

function Budget({ game, change }) {
  return <div className="ad-budget">
    <label>Stage
      <select value={game.stage} onChange={e => change({ stage: e.target.value })}>
        <option value="">Any</option>
        {[2, 3, 4, 5, 6, 7].map(s => <optgroup key={s} label={"Stage " + s}>
          {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n}>{s}-{n}</option>)}
        </optgroup>)}
      </select>
    </label>
    <label>Level
      <select value={game.level} onChange={e => change({ level: e.target.value, xpLeft: "" })}>
        <option value="">Any</option>
        {[2, 3, 4, 5, 6, 7, 8, 9, 10].map(l => <option key={l}>{l}</option>)}
      </select>
    </label>
    {["hp", "gold"].map(k => <label key={k}>
      <span>{k === "hp" ? <><Heart size={12} /> HP</> : <><Coins size={12} /> Gold</>}</span>
      <input type="text" inputMode="numeric" maxLength={3} placeholder="—" value={game[k]}
        onChange={e => change({ [k]: e.target.value.replace(/[^0-9]/g, "") })} />
    </label>)}
  </div>;
}

// xpLeft is the player's quoted gold cost, including any XP modifiers.
function detailSummary({ stars, form, removers, xpLeft }) {
  const tracked = Object.keys(stars).length;
  return [
    forms[form], xpLeft && xpLeft + "g to level", removers && removers + (removers === "1" ? " remover" : " removers"),
    tracked && tracked + (tracked === 1 ? " unit tracked" : " units tracked"),
  ].filter(Boolean).join(" · ");
}

function BoardDetails({ game, change, champions }) {
  const { owned, stars, copies, form, removers, xpLeft } = game;
  function edit(id, field, value) {
    const next = { stars: { ...stars }, copies: { ...copies } };
    if (value) next[field][id] = Number(value);
    else delete next[field][id];
    if (field === "copies" && value) next.stars[id] = tier(Number(value));
    if (field === "stars" && copies[id] && tier(copies[id]) !== next.stars[id]) delete next.copies[id];
    change(next);
  }
  return <details className="ad-details">
    <summary>
      <strong>Board Details</strong>
      <small>{detailSummary(game) || "Stars, copies, fights, XP & removers"}</small>
      <ChevronDown size={14} aria-hidden />
    </summary>
    <div className="ad-form">
      <label>Recent Fights
        <select value={form} onChange={e => change({ form: e.target.value })}>
          <option value="">Unknown</option>
          {Object.entries(forms).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
      <label>Gold to next level
        <input inputMode="numeric" maxLength={3} value={xpLeft} disabled={!game.level} aria-describedby="ad-xp-cost"
          placeholder={game.level ? "—" : "Set level first"}
          onChange={e => change({ xpLeft: e.target.value.replace(/\D/g, "") })} />
      </label>
      <label>Item Removers
        <input inputMode="numeric" maxLength={2} value={removers} placeholder="—"
          onChange={e => change({ removers: e.target.value.replace(/\D/g, "") })} />
      </label>
    </div>
    <small id="ad-xp-cost">Enter the cost to buy your remaining XP now. Leave it blank if unsure.</small>
    {owned.length ? <>
      <small>Count copies on the board and bench. A 2★ counts as 3 and a 3★ as 9. Leave unknown totals blank.</small>
      <div className="ad-unit-grid">{owned.map(id => {
        const unit = champions.find(c => c.id === id);
        const name = unit?.name || id;
        return <div className="ad-unit-detail" key={id}>
          <span><ChampionIcon src={unit?.icon} name={name} size={24} />{name}</span>
          <label>Stars
            <select aria-label={name + " Stars"} value={stars[id] ?? ""} onChange={e => edit(id, "stars", e.target.value)}>
              <option value="">—</option>
              {[1, 2, 3].map(n => <option key={n} value={n}>{n}★</option>)}
            </select>
          </label>
          <label>Copies
            <select aria-label={name + " Copies"} value={copies[id] ?? ""} onChange={e => edit(id, "copies", e.target.value)}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <option key={n}>{n}</option>)}
            </select>
          </label>
        </div>;
      })}</div>
    </> : <small>Add owned champions to track stars and copies.</small>}
  </details>;
}

export function GamePanel({ stats, itemMeta, championMeta, game, change, excludedCount, pivot = false, children, augments }) {
  const [open, show] = useState(pivot);
  const names = stats.champion_names || {};
  const champions = useMemo(() => Object.entries(names).map(([id, name]) => {
    const origin = championMeta[id]?.traits?.[0];
    const duplicate = Object.values(names).filter(n => name === n).length > 1;
    return { id, name: duplicate && origin ? name + " · " + origin : name,
      icon: championMeta[id]?.icon || stats.champion_icons?.[id] };
  }).sort((a, b) => a.name.localeCompare(b.name)), [names, championMeta, stats]);
  const items = useMemo(() => {
    const byID = new Map();
    for (const [id, name] of Object.entries(stats.item_names || {})) {
      const item = itemMeta[id];
      if (!byID.has(id)) byID.set(id, { id, name, meta: item, icon: item?.icon || stats.item_icons?.[id] });
      for (const part of item?.recipe || []) byID.set(part.id, { ...part, meta: itemMeta[part.id], component: true });
    }
    return [...byID.values()].sort((a, b) => Number(!!b.component) - Number(!!a.component) || a.name.localeCompare(b.name));
  }, [stats, itemMeta]);
  const quests = Number(stats.tft_set) === 19 || Object.keys(names).some(unlockFor);
  const summary = [
    game.stage && "Stage " + game.stage, game.level && "Level " + game.level,
    game.hp && game.hp + " HP", game.gold && game.gold + " Gold",
    game.owned.length > 0 && game.owned.length + " owned", game.contested.length > 0 && game.contested.length + " contested",
    game.items.length > 0 && game.items.length + (game.items.length === 1 ? " item" : " items"),
    !open && detailSummary(game),
    quests && !open && unlockState(SERAPHINE, game) === "missed" && "Seraphine missed",
    !open && excludedCount > 0 && excludedCount + (excludedCount === 1 ? " lineup excluded" : " lineups excluded"),
    !open && game.unlocked.length > 0 && game.unlocked.length + " unlocked",
    ...Object.entries(questCounters).map(([id, { field, goal }]) =>
      !open && game[field] && !game.unlocked.includes(id) && unlockState(id, game) !== "missed"
        && unlockFor(id).name + " " + game[field] + "/" + goal),
  ].filter(Boolean);
  const editor = quests && <ChampionUnlocks key={pastDeadline(SERAPHINE, game)} {...{ game, change, stats, championMeta, excludedCount }} />;
  return <><section className="ad-game advisor-panel" aria-label="Current Game">
    <div className="advisor-line">
      <button className="ad-summary" aria-label="Your Board" aria-expanded={open} onClick={() => show(!open)}>
        <LayoutGrid size={17} />
        <strong>Your Board</strong>
        <small>{summary.join(" · ") || (quests ? "Stage, Units, Unlocks & Items" : "Units, Items & Economy")}</small>
        <ChevronDown size={16} />
      </button>
      {open && hasGame(game) && <button className="advisor-text" onClick={() => change(emptyGame, true)}>Clear Board &amp; Items</button>}
    </div>
    {open && <>
      <div className="ad-fields">
        <Budget game={game} change={change} />
        <PickField name="owned" label="Owned" entries={champions} game={game} change={change} />
        <PickField name="contested" label="Contested" entries={champions} game={game} change={change} />
        <PickField name="items" label="Items" entries={items} game={game} change={change} />
      </div>
      {children}
      <BoardDetails game={game} change={change} champions={champions} />
      {pivot && quests ? <details className="pv-quests">
        <summary>Champion Unlocks {excludedCount > 0 && <small>{excludedCount} excluded</small>} <ChevronDown size={14} /></summary>
        {editor}
      </details> : editor}
      <div className="ad-controls">
        <small>{pivot ? "Use active units for Play Now. Add bench units to compare full pivots." : "Use active units for Play Now. Item changes also update your inventory."}</small>
        {pivot && augments}
        {!pivot && <a className="advisor-text" href="#/advisor?mode=pivot">Compare Pivots <ArrowUpRight size={14} /></a>}
        <button className="hc-control" type="button" onClick={() => {
          show(false);
          requestAnimationFrame(() => document.querySelector(game.owned.length >= 4 ? ".round-advice" : pivot ? ".pv-comparison" : ".ip-result .advisor-results, .advisor-results, .ip-result")?.scrollIntoView({ block: "start" }));
        }}>{pivot ? "View Pivots" : "View Picks"}</button>
      </div>
    </>}
  </section>
  {(!pivot || !open) && augments}</>;
}

export function GameAdvice({ comp, game, stats, championMeta, itemMeta, featured, pivotFrom, onOpen }) {
  const { keep, blocked, gear, alternatives = [], unmatched = [] } = comp.match;
  const display = id => stats.champion_names?.[id] || id;
  const locked = new Set(buildUnlocks(comp, game).map(rule => rule.id));
  const itemName = id => itemMeta[id]?.name || stats.item_names?.[id] || id;
  const inspect = entry => onOpen({ ...comp, initialItem: entry.id, initialHolder: entry.holder.id });
  const hasBoard = hasGame({ ...game, items: [] });
  const condition = id => locked.has(id) ? " if unlocked" :
    !game.owned.includes(id) && (game.owned.length || game.contested.includes(id)) ? " when available" : "";
  const shared = pivotFrom && lineup(comp).filter(id => lineup(pivotFrom).includes(id));
  const changes = pivotFrom && lineup(comp).filter(id => !lineup(pivotFrom).includes(id));
  if (!featured) return <div className="ad-reason">
    {shared && <p><strong>{shared.length} shared</strong> · Add {changes.length ?
      changes.slice(0, 3).map(display).join(", ") + (changes.length > 3 ? " +" + (changes.length - 3) : "") : "no new units"}</p>}
    {!!keep.length && <p>Keep {keep.map(display).join(", ")}</p>}
    {!!blocked.length && <p className="ad-caution">Contested · {blocked.map(display).join(", ")}</p>}
    {!!gear.length && <button type="button" className="ad-inspect" onClick={() => inspect(gear[0])}>
      {gear[0].held ? (game.owned.length ? "Item fit" : "Equip") : "Craft"} {itemName(gear[0].id)} for {display(gear[0].holder.id)}
      {condition(gear[0].holder.id)}
      <ArrowUpRight size={14} aria-hidden />
    </button>}
  </div>;
  const finish = finishContext(comp, game, stats);
  return <section className="ad-move">
    <h4>{hasBoard ? "Suggested Move" : "Item Fit"}</h4>
    {!!hasBoard && <p>{nextMove(comp, game, championMeta)}</p>}
    {finish && <p>{finish}</p>}
    {!!game.owned.length && <p>{keep.length ? <><strong>Keep</strong> {keep.map(display).join(", ")}</> : "No owned champions in this example."}</p>}
    {!!blocked.length && <p className="ad-caution">Contested · {blocked.map(display).join(", ")}</p>}
    {gear.map(({ id, holder, held, n, copies }) => {
      const item = itemMeta[id];
      const name = itemName(id);
      return <button className="ad-equipped" type="button" key={id} aria-haspopup="dialog"
        aria-label={"View " + name + " on " + display(holder.id) + " in Item Stats"}
        onClick={() => inspect({ id, holder })}>
        <ItemIcon src={item?.icon || stats.item_icons?.[id]} name={name} meta={item} size={22} />
        <span>{held ? (game.owned.length ? "Item fit" : "Equip") : "Craft"} {name} for <b>{display(holder.id)}</b>{condition(holder.id)}{copies > 1 && " · " + copies + " owned"}</span>
        <small>{holder.n.toLocaleString()} of {n.toLocaleString()} copies
          {Number.isFinite(holder.avg) && <> · {holder.avg.toFixed(2)} Avg. on {display(holder.id)}</>}</small>
        <ArrowUpRight size={14} aria-hidden />
      </button>;
    })}
    {!!alternatives.length && <p className="ad-alternative">
      <strong>Swap Options</strong> · These items compete for occupied slots.
      {alternatives.map(entry => <button key={entry.id} type="button" className="ad-inspect"
        onClick={() => inspect(entry)}>{itemName(entry.id)} on {display(entry.holder.id)}
        <ArrowUpRight size={14} aria-hidden /></button>)}
    </p>}
    {!!gear.length && !!unmatched.length && <p>No reported holder on this lineup for {unmatched.map(itemName).join(", ")}.</p>}
    {!!game.items.length && !gear.length && <p>No reported holder for your items or current recipes on this lineup.</p>}
  </section>;
}
