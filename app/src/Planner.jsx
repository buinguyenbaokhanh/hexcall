import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ChevronDown, ChevronRight, Loader2, Minus, Plus,
  Search, Undo2, X,
} from "lucide-react";
import { ChampionIcon, ItemIcon, carryIdFromSig } from "./icons.jsx";
import "./planner.css";

// Keep the recognizable short labels on small screens. Recipes and artwork
// still come from the published set, including double-component recipes.
const SHORT_NAMES = {
  BFSword: "Sword", RecurveBow: "Bow", NeedlesslyLargeRod: "Rod",
  TearOfTheGoddess: "Tear", ChainVest: "Vest", NegatronCloak: "Cloak",
  GiantsBelt: "Belt", SparringGloves: "Gloves", Spatula: "Spatula", FryingPan: "Pan",
};

function componentIndex(itemMeta, setNumber, items) {
  const components = new Map();
  const recipes = [];
  // The reference catalogue spans sets. Follow the namespace in the sample,
  // retaining current recipes even when a small region lacks item statistics.
  const ids = Object.keys(items || {});
  const useDA = ids.length ? ids.some((id) => id.startsWith("DA_")) : setNumber >= 18;
  for (const [id, meta] of Object.entries(itemMeta || {})) {
    if (meta.recipe?.length !== 2 || !meta.recipe.every((c) => c?.id && c.id !== id)) continue;
    if (!items?.[id]) {
      const set = id.match(/^(?:DA_|TFT)(\d+)_/)?.[1];
      if (set && Number(set) !== Number(setNumber)) continue;
      if (useDA ? !id.startsWith("DA_") : !/^TFT\d*_Item_(?!Corrupted)/.test(id)) continue;
    }
    recipes.push({ ...meta, id, name: meta.name || id });
    for (const c of meta.recipe) {
      const key = c.id.split("_").pop();
      components.set(c.id, {
        ...c, meta: itemMeta[c.id], short: SHORT_NAMES[key] || c.name,
        order: Object.keys(SHORT_NAMES).indexOf(key),
      });
    }
  }
  return { components: [...components.values()].sort((a, b) => a.order - b.order), recipes };
}

function missingFrom(have, recipe) {
  const pool = { ...have };
  return recipe.filter(({ id }) => {
    if (!pool[id]) return true;
    pool[id] -= 1;
    return false;
  });
}

function readDraft(key, components) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    return Object.fromEntries(components.flatMap(({ id }) =>
      Number.isSafeInteger(saved?.[id]) && saved[id] > 0 ? [[id, saved[id]]] : []));
  } catch {
    return {};
  }
}

function Average({ value, baseline }) {
  return <strong className="ip-average" data-good={value < baseline || undefined}>
    {value?.toFixed(2) ?? "—"}
  </strong>;
}

function RecipePair({ recipe }) {
  return <span className="ip-pair" title={recipe.map((c) => c.name).join(" + ")}>
    <ItemIcon src={recipe[0].icon} name={recipe[0].name} size={22} />
    <Plus size={12} aria-hidden />
    <ItemIcon src={recipe[1].icon} name={recipe[1].name} size={22} />
  </span>;
}

function ItemDetail({ row, stats, onOpenComp, edit }) {
  const [filter, setFilter] = useState(null);
  const nameOf = (id) => stats.champion_names?.[id] || id;
  const baseline = stats.baseline_placement;
  // Compare holders of this item only. A holder's n is paired with its own
  // mean, never summed across other items the same board may have equipped.
  const holders = [...(stats.item_holders?.[row.id] || [])].sort((a, b) => b.n - a.n).slice(0, 6);
  const selectedHolder = holders.find((h) => h.champion === filter);
  const via = new Map();
  for (const { champion } of holders) {
    if (selectedHolder && selectedHolder.champion !== champion) continue;
    for (const { comp } of stats.champion_comps?.[champion] || []) {
      if (!stats.comps?.[comp]) continue;
      if (!via.has(comp)) via.set(comp, []);
      via.get(comp).push(nameOf(champion));
    }
  }
  // champion_comps describes a subset. Use the full comp's mean here and in
  // its modal so opening a board doesn't silently change its placement.
  const comps = [...via.keys()].map((sig) => ({
    ...stats.comps[sig], sig, name: stats.comp_names?.[sig] || sig,
  })).sort((a, b) => a.avg_placement - b.avg_placement).slice(0, 6);
  const ready = !row.missing.length;
  const action = ready ? "Use Components" :
    row.missing.length === 2 ? "Add Both Components" : "Complete with " + row.missing[0].name;

  return (
    <section className="ip-detail" aria-label={row.name + " Details"}>
      <div className="ip-detail-name">
        <ItemIcon src={row.icon} name={row.name} size={44} meta={row} />
        <div>
          <h3>{row.name}</h3>
          <p>{row.recipe.map((c) => c.name).join(" + ")}</p>
        </div>
      </div>
      {row.description && <p>{row.description}</p>}
      {row.stat ? (
        <div className="ip-metrics">
          <div>Avg. Place<Average value={row.stat.avg_placement} baseline={baseline} /></div>
          <div>Top 4<strong>{(row.stat.top4_rate * 100).toFixed(1)}%</strong></div>
          <div>Boards<strong>{row.stat.n.toLocaleString()}</strong></div>
        </div>
      ) : <p>There aren’t enough boards to show placement for this recipe.</p>}
      <button className="ip-action" onClick={() => ready ? edit(row.recipe, -1) : edit(row.missing, 1, row.id)}>
        {ready ? <Minus size={15} /> : <Plus size={15} />}{action}
      </button>
      <div className="ip-subheading">
        <h4>Item Holders</h4>
        {holders.length > 0 && <span>Boards · Avg. Place</span>}
      </div>
      {holders.length ? <div className="ip-holders">
        {holders.map((holder) => (
          <button key={holder.champion} aria-pressed={holder === selectedHolder} aria-describedby={"holder-" + holder.champion}
                  aria-label={"Filter Comps by " + nameOf(holder.champion)}
                  onClick={() => setFilter(holder === selectedHolder ? null : holder.champion)}>
            <ChampionIcon unitId={holder.champion} src={stats.champion_icons?.[holder.champion]}
                          name={nameOf(holder.champion)} size={29} />
            <div>
              <b>{nameOf(holder.champion)}</b>
              <span id={"holder-" + holder.champion}>
                {holder.n.toLocaleString()}<span className="sr-only"> boards</span> · <span className="sr-only">average placement </span>
                <Average value={holder.avg_placement} baseline={baseline} />
              </span>
            </div>
          </button>
        ))}
      </div> : <p>No holder data for this item in the selected sample.</p>}
      {holders.length > 0 && <>
        <div className="ip-subheading">
          <h4>{selectedHolder ? "Comps with " + nameOf(selectedHolder.champion) : "Compatible Comps"}</h4>
          {selectedHolder ? <button onClick={() => setFilter(null)}>All Holders</button> : <span>Avg. Place</span>}
        </div>
        <p>{!comps.length ? "No comps in this sample for the selected holder." :
          "Select a holder to narrow the list. Average placement covers all builds of each comp."}</p>
        {comps.map((comp) => {
          const carry = carryIdFromSig(comp.sig);
          return (
            <button key={comp.sig} className="ip-comp" onClick={() => onOpenComp(comp)}>
              <ChampionIcon unitId={carry} src={stats.champion_icons?.[carry]} name={nameOf(carry)} size={30} />
              <span><b>{comp.name}</b><small>With {via.get(comp.sig).join(", ")}</small></span>
              <Average value={comp.avg_placement} baseline={baseline} />
              <ChevronRight size={15} aria-hidden />
            </button>
          );
        })}
      </>}
    </section>
  );
}

function PlannerBoard({ components, recipes, stats, onOpenComp, storageKey }) {
  const [have, setHave] = useState(() => readDraft(storageKey, components));
  const [previous, setPrevious] = useState(null);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState(null);
  const [query, setQuery] = useState("");
  const [compact, setCompact] = useState(false);
  const planner = useRef(null);
  const reveal = useRef(false);
  const selectedRow = useRef(null);
  const undo = useRef(null);
  useEffect(() => {
    try {
      if (Object.keys(have).length) sessionStorage.setItem(storageKey, JSON.stringify(have));
      else sessionStorage.removeItem(storageKey);
    } catch { /* Private browsing can disable tab storage. */ }
  }, [storageKey, have]);
  useLayoutEffect(() => {
    // Measure before first paint so the desktop detail pane never overflows a phone.
    const element = planner.current;
    const resize = (width) => setCompact(width < 780);
    resize(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // A recipe action can collapse a long mobile list. Keep the result or
  // its undo control in view when the original button leaves the page.
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const target = selected ? selectedRow.current : undo.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [have, selected]);

  const held = Object.values(have).reduce((a, b) => a + b, 0);
  const rows = useMemo(() => {
    const all = recipes.map((r) => ({ ...r, missing: missingFrom(have, r.recipe), stat: stats.items?.[r.id] }));
    const byPlacement = (x, y) => (x.stat?.avg_placement ?? 99) - (y.stat?.avg_placement ?? 99);
    return {
      all: all.sort((x, y) => (y.stat?.n || 0) - (x.stat?.n || 0)),
      ready: all.filter((r) => !r.missing.length).sort(byPlacement),
      close: all.filter((r) => r.missing.length === 1).sort(byPlacement),
    };
  }, [recipes, have, stats]);
  const currentTab = tab || (rows.ready.length ? "ready" : held ? "close" : "all");
  const term = query.trim().toLowerCase().replace(/['’.]/g, "");
  const matches = rows[currentTab].filter((r) => [r, ...r.recipe].some((i) =>
    (i.name || i.id).toLowerCase().replace(/['’.]/g, "").includes(term)));
  const active = matches.find((r) => r.id === selected) || (compact ? null : matches[0]);

  // The first recipe for a missing component has the best average placement
  // because the one-away list is sorted. Count each distinct recipe once.
  const gains = components.map((component) => ({
    ...component, unlocks: rows.close.filter((r) => r.missing[0].id === component.id),
  })).filter((g) => g.unlocks.length)
    .sort((a, b) => b.unlocks.length - a.unlocks.length ||
      (a.unlocks[0].stat?.avg_placement ?? 99) - (b.unlocks[0].stat?.avg_placement ?? 99))
    .slice(0, 4);

  function changeInventory(next, selection = null) {
    setPrevious(have);
    setHave(next);
    setSelected(selection);
    setTab(null);
    setQuery("");
  }
  function edit(parts, delta, selection) {
    const next = { ...have };
    for (const part of parts) {
      next[part.id] = (next[part.id] || 0) + delta;
      if (next[part.id] <= 0) delete next[part.id];
    }
    reveal.current = Boolean(selection) || parts.length === 2;
    changeInventory(next, selection);
  }

  const details = active && <ItemDetail key={active.id} row={active} stats={stats} edit={edit} onOpenComp={onOpenComp} />;
  return (
    <div className="item-planner" ref={planner}>
      <section className="ip-panel ip-inventory">
        <div className="ip-header">
          <h2>Your Components <span>{held}</span></h2>
          <button ref={undo} disabled={!previous} onClick={() => { changeInventory(previous); setPrevious(null); }}>
            <Undo2 size={14} />Undo
          </button>
          <button disabled={!held && !query && !tab} onClick={() => changeInventory({})}>
            <X size={15} />Clear
          </button>
        </div>
        <div className="ip-grid">
          {components.map((c) => (
            <button key={c.id} data-held={have[c.id] || undefined} onClick={() => edit([c], 1)}
                    aria-label={"Add " + c.name} title={c.name}>
              <ItemIcon src={c.icon} name={c.name} size={38}
                        meta={c.meta?.description || c.meta?.stats?.length ? c.meta : null} />
              <span>{c.short}</span>
              {have[c.id] ? <b>{have[c.id]}</b> : <Plus size={13} aria-hidden />}
            </button>
          ))}
        </div>
        {held ? (
          <div className="ip-remove">
            {components.filter((c) => have[c.id]).map((c) => (
              <button key={c.id} onClick={() => edit([c], -1)} aria-label={"Remove " + c.name}>
                <Minus size={14} />{compact ? c.short : c.name} × {have[c.id]}
              </button>
            ))}
          </div>
        ) : <p>Select components to see what you can build. Select the same one twice for a pair.</p>}
        <span className="sr-only" role="status">
          {held} components, {rows.ready.length} ready to build, {rows.close.length} one away.
        </span>
      </section>

      <div className="ip-layout" data-compact={compact || undefined}>
        <section className="ip-panel ip-recipes">
          <div className="ip-tabs" role="group" aria-label="Filter Recipes">
            {Object.entries({ all: "All Recipes", ready: "Ready", close: "One Away" }).map(([id, label]) => (
              <button key={id} aria-pressed={currentTab === id}
                      onClick={() => { setTab(id); setSelected(null); setQuery(""); }}>
                {label} <span>{rows[id].length}</span>
              </button>
            ))}
          </div>
          <label className="ip-search">
            <Search size={16} aria-hidden />
            <input type="search" aria-label="Search Recipes" placeholder="Item or Component"
                   value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); }} />
          </label>
          <div className="ip-subheading">
            <h3>{currentTab === "all" ? "Most Played" : currentTab === "ready" ? "Ready to Build" : "One Component Away"}</h3>
            <span>Avg. Place</span>
          </div>
          <div className="ip-rows scroll-thin" key={currentTab + query}>
            {matches.map((row) => {
              const open = active?.id === row.id;
              return <React.Fragment key={row.id}>
                <button ref={open ? selectedRow : null} className="ip-row" aria-label={row.name} aria-expanded={open}
                        onClick={() => setSelected(open && compact ? null : row.id)}>
                  <ItemIcon src={row.icon} name={row.name} size={33} meta={row} />
                  <span>
                    <b>{row.name}</b>
                    <small>{currentTab === "close" ? "Needs " + row.missing[0].name :
                      row.stat ? row.stat.n.toLocaleString() + " Boards" : "No Sample"}</small>
                  </span>
                  <RecipePair recipe={row.recipe} />
                  <Average value={row.stat?.avg_placement} baseline={stats.baseline_placement} />
                  {compact && open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {compact && open && details}
              </React.Fragment>;
            })}
            {!matches.length && <div className="ip-empty">
              <p>{term ? "No matching recipes." : currentTab === "ready"
                ? "Add two matching components to complete a recipe."
                : held ? "No recipes are one component away." : "Select a component to see what pairs with it."}</p>
              <button onClick={() => { setTab("all"); setQuery(""); }}>Browse All Recipes</button>
            </div>}
          </div>
          {gains.length > 0 && <div className="ip-gains">
            <h3>Carousel Priorities</h3>
            <p>Each option shows how many new recipes it unlocks and the one with the best average placement.</p>
            {gains.map((g) => (
              <button key={g.id} onClick={() => edit([g], 1, g.unlocks[0].id)} aria-label={"Try Adding " + g.name}>
                <ItemIcon src={g.icon} name={g.name} size={25} />
                <b>{g.short} <small>({g.unlocks.length})</small></b>
                <ArrowRight size={14} aria-hidden />
                <ItemIcon src={g.unlocks[0].icon} name={g.unlocks[0].name} size={25} meta={g.unlocks[0]} />
                <span>{g.unlocks[0].name}</span>
                <Plus size={16} aria-hidden />
              </button>
            ))}
          </div>}
        </section>
        {!compact && details && <div className="ip-panel">{details}</div>}
      </div>
    </div>
  );
}

export default function Planner({ stats, itemMeta, onOpenComp, catalogLoading, onRetry }) {
  const index = useMemo(() => componentIndex(itemMeta, stats.tft_set, stats.items), [itemMeta, stats.tft_set, stats.items]);
  const storageKey = "hexcall:planner:" + (stats.tft_set || stats.patch);
  if (!index.recipes.length) return (
    <div className="item-planner ip-panel ip-empty" role="status">
      {catalogLoading ? <p><Loader2 className="inline animate-spin" size={16} /> Loading Recipes…</p> : <>
        <p>Recipes are unavailable for this sample.</p>
        {onRetry && <button onClick={() => onRetry()}>Retry</button>}
      </>}
    </div>
  );
  return <PlannerBoard key={storageKey} storageKey={storageKey} {...index} stats={stats} onOpenComp={onOpenComp} />;
}
