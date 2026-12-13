import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, Coins, Heart, LayoutGrid, Plus, Search, X } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { matchesSearch, normalize, searchTerm } from "./compRanking.js";
import { emptyGame, hasGame, lineup, nextMove } from "./boardAdvice.js";

function read(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) || {}; }
  catch { return {}; }
}

export function useGame(storageKey) {
  const key = storageKey + ":game";
  const [game, set] = useState(() => {
    const previous = read(key);
    if (Object.keys(emptyGame).every(k => Array.isArray(emptyGame[k])
      ? Array.isArray(previous[k]) && previous[k].every(id => typeof id === "string")
      : typeof previous[k] === "string")) return Object.fromEntries(Object.keys(emptyGame).map(k => [k, previous[k]]));
    return emptyGame;
  });
  const change = update => {
    const next = { ...game, ...update };
    set(next);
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
  const options = entries.filter(e => (!selected.includes(e.id) || e.component)
    && matchesSearch(e.name, query))
    .sort((a, b) => Number(normalize(b.name).startsWith(term)) - Number(normalize(a.name).startsWith(term)))
    .slice(0, 8);
  function choose(entry) {
    if (!entry) return;
    change({ [name]: [...selected, entry.id] });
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
      <select value={game.level} onChange={e => change({ level: e.target.value })}>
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

export function GamePanel({ stats, itemMeta, championMeta, game, change }) {
  const [open, show] = useState(false);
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
  const imports = useMemo(() => {
    const key = "hexcall:planner:" + (stats.tft_set || stats.patch);
    return [key, key + ":built"].flatMap(k => Object.entries(read(k)).flatMap(([id, count]) =>
      items.some(e => e.id === id) && Number.isInteger(count) && count > 0 ? Array(Math.min(30, count)).fill(id) : []));
  }, [stats, items]);
  const summary = [
    game.stage && "Stage " + game.stage, game.level && "Level " + game.level,
    game.hp && game.hp + " HP", game.gold && game.gold + " Gold",
    game.owned.length > 0 && game.owned.length + " owned", game.contested.length > 0 && game.contested.length + " contested",
    game.items.length > 0 && game.items.length + (game.items.length === 1 ? " item" : " items"),
  ].filter(Boolean);
  return <section className="ad-game advisor-panel" aria-label="Current Game">
    <div className="advisor-line">
      <button className="ad-summary" aria-label="Your Board" aria-expanded={open} onClick={() => show(!open)}>
        <LayoutGrid size={17} />
        <strong>Your Board</strong>
        <small>{summary.join(" · ") || "Add champions, items and economy for tailored picks"}</small>
        <ChevronDown size={16} />
      </button>
      {hasGame(game) && <button className="advisor-text" onClick={() => change(emptyGame)}>Clear Board</button>}
    </div>
    {open && <>
      <div className="ad-fields">
        <Budget game={game} change={change} />
        <PickField name="owned" label="Owned" entries={champions} game={game} change={change} />
        <PickField name="contested" label="Contested" entries={champions} game={game} change={change} />
        <PickField name="items" label="Items" entries={items} game={game} change={change} />
      </div>
      <div className="ad-controls">
        <small>All fields optional. Add a component twice for a pair.</small>
        {imports.length > 0 && <button className="advisor-text" onClick={() => change({ items: imports })}>
          {game.items.length ? "Replace Items from Planner" : "Use Planner Items"}</button>}
        <button className="hc-control" type="button" onClick={() => {
          show(false);
          requestAnimationFrame(() => document.querySelector(".advisor-results")?.scrollIntoView({ block: "start" }));
        }}>View Picks</button>
      </div>
    </>}
  </section>;
}

export function GameAdvice({ comp, game, stats, championMeta, itemMeta, featured, pivotFrom }) {
  const { keep, blocked, gear } = comp.match;
  const display = id => stats.champion_names?.[id] || id;
  const shared = pivotFrom && lineup(comp).filter(id => lineup(pivotFrom).includes(id));
  const changes = pivotFrom && lineup(comp).filter(id => !lineup(pivotFrom).includes(id));
  if (!featured) return <div className="ad-reason">
    {shared && <p><strong>{shared.length} shared</strong> · Add {changes.length ?
      changes.slice(0, 3).map(display).join(", ") + (changes.length > 3 ? " +" + (changes.length - 3) : "") : "no new units"}</p>}
    {!!keep.length && <p>Keep {keep.map(display).join(", ")}</p>}
    {!!blocked.length && <p className="ad-caution">Contested · {blocked.map(display).join(", ")}</p>}
    {!!gear.length && <p>{gear[0].held ? "Equip" : "Craft"} {stats.item_names?.[gear[0].id]} for {display(gear[0].holder.id)}</p>}
  </div>;
  return <section className="ad-move">
    <h4>Suggested Move</h4>
    <p>{nextMove(comp, game, championMeta)}</p>
    {!!game.owned.length && <p>{keep.length ? <><strong>Keep</strong> {keep.map(display).join(", ")}</> : "No owned champions in this example."}</p>}
    {!!blocked.length && <p className="ad-caution">Contested · {blocked.map(display).join(", ")}</p>}
    {gear.slice(0, 3).map(({ id, holder, held, n }) => {
      const item = itemMeta[id];
      const name = item?.name || stats.item_names?.[id] || id;
      return <p className="ad-equipped" key={id}>
        <ItemIcon src={item?.icon || stats.item_icons?.[id]} name={name} meta={item} size={22} />
        <span>{held ? "Equip" : "Craft"} {name} for <b>{display(holder.id)}</b></span>
        <small>{holder.n} of {n} copies</small>
      </p>;
    })}
    {!!game.items.length && !gear.length && <p>No reported holder for your items or current recipes on this lineup.</p>}
  </section>;
}
