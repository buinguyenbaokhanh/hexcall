import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ChevronDown, ChevronRight, Hammer, Loader2, Minus, Plus,
  Search, Undo2, X,
} from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { matchesSearch, metricColor } from "./compRanking.js";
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

function saveDraft(key, data) {
  try {
    if (Object.keys(data).length) sessionStorage.setItem(key, JSON.stringify(data));
    else sessionStorage.removeItem(key);
  } catch { /* The planner still works if storage is blocked. */ }
}

function lastView(key, recipes) {
  try {
    const view = JSON.parse(sessionStorage.getItem(key));
    return {
      tab: ["all", "ready", "close"].includes(view?.tab) ? view.tab : null,
      selected: recipes.some(r => r.id === view?.selected) ? view.selected : null,
      query: typeof view?.query === "string" ? view.query : "",
    };
  } catch {
    return { tab: null, selected: null, query: "" };
  }
}

function adjustCounts(counts, parts, delta) {
  const next = { ...counts };
  for (const { id } of parts) {
    next[id] = (next[id] || 0) + delta;
    if (next[id] <= 0) delete next[id];
  }
  return next;
}

function Average({ value }) {
  return <strong className="ip-average" style={{ color: metricColor("avg_placement", value) }}>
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

function ObservedComps({ row, stats, championMeta, onOpenComp }) {
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("copies");
  const [limit, setLimit] = useState(5);
  const nameOf = (id) => championMeta?.[id]?.name || stats.champion_names?.[id] || id;
  const iconOf = (id) => championMeta?.[id]?.icon || stats.champion_icons?.[id];
  const { comps, holders } = useMemo(() => {
    // A popular holder's other comps provide no evidence about this item.
    // Count only the copies published in each comp's own item breakdown.
    const totals = new Map();
    const comps = [];
    for (const [sig, comp] of Object.entries(stats.comps || {})) {
      const use = comp.item_uses?.[row.id];
      if (!use?.n) continue;
      const reported = (use.holders || []).filter(h => h.id && h.n > 0).sort((a, b) => b.n - a.n);
      for (const h of reported) totals.set(h.id, (totals.get(h.id) || 0) + h.n);
      comps.push({ sig, item: use, reported });
    }
    return { comps, holders: [...totals].sort((a, b) => b[1] - a[1]) };
  }, [stats, row.id]);

  if (!comps.length) {
    const global = [...(stats.item_holders?.[row.id] || [])].sort((a, b) => b.n - a.n);
    return <>
      <div className="ip-subheading"><h4>Compatible Comps</h4></div>
      <p>There are too few reported copies to match this item to a comp.</p>
      {!!global.length && <>
        <div className="ip-subheading"><h4>Holders Across All Boards</h4><span>Boards · Avg. Place</span></div>
        <div className="ip-global-holders">{global.slice(0, 6).map(h =>
          <div key={h.champion}><span>{nameOf(h.champion)}</span><span>{h.n.toLocaleString()} · {h.avg_placement?.toFixed(2)}</span></div>
        )}</div>
      </>}
    </>;
  }

  const active = holders.some(([id]) => id === filter) ? filter : "";
  const matches = comps.map(({ sig, item, reported }) => ({
    sig, item, holder: active ? reported.find(h => h.id === active) : reported[0],
  })).filter(entry => !active || entry.holder);
  const sample = entry => active ? entry.holder : entry.item;
  const share = entry => (entry.holder?.n || 0) / entry.item.n;
  const byVolume = (a, b) => sample(b).n - sample(a).n;
  const byPlacement = (a, b) => (sample(a).avg ?? 9) - (sample(b).avg ?? 9);
  matches.sort((a, b) => {
    if (sort === "placement") return byPlacement(a, b) || byVolume(a, b);
    if (sort === "share") return share(b) - share(a) || byVolume(a, b);
    return byVolume(a, b) || byPlacement(a, b);
  });
  function chooseHolder(id) {
    setFilter(id);
    setLimit(5);
  }

  return <>
    {!!holders.length && <>
      <div className="ip-subheading">
        <h4>Item Holders</h4>
        <label className="ip-select">
          <select value={active} aria-label="Filter by Item Holder" onChange={e => chooseHolder(e.target.value)}>
            <option value="">All Holders</option>
            {holders.map(([id]) => <option key={id} value={id}>{nameOf(id)}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden />
        </label>
      </div>
      <div className="ip-holders">
        {holders.slice(0, 3).map(([id, n]) =>
          <button key={id} aria-pressed={id === active} aria-label={"Filter Comps by " + nameOf(id)}
                  onClick={() => chooseHolder(active === id ? "" : id)}>
            <ChampionIcon unitId={id} src={iconOf(id)} name={nameOf(id)} size={29} />
            <span><b>{nameOf(id)}</b>{n.toLocaleString()} copies</span>
          </button>
        )}
      </div>
    </>}
    <div className="ip-subheading">
      <h4>{active ? "Comps with " + nameOf(active) : "Compatible Comps"} <small>{matches.length}</small></h4>
      <label className="ip-select">
        <select value={sort} aria-label="Sort Compatible Comps" onChange={e => { setSort(e.target.value); setLimit(5); }}>
          <option value="copies">Most Copies</option>
          <option value="share">Holder Share</option>
          <option value="placement">Avg. Place</option>
        </select>
        <ChevronDown size={14} aria-hidden />
      </label>
    </div>
    <div className="ip-comp-labels"><span>Holder · Share of Copies</span><span>{active ? "Holder" : "Item"} Avg. Place</span></div>
    {matches.slice(0, limit).map(entry => {
      const { sig, item, holder } = entry;
      const comp = stats.comps[sig];
      const name = stats.comp_names?.[sig] || sig;
      return (
        <button type="button" key={sig} className="ip-comp" aria-haspopup="dialog"
                onClick={() => onOpenComp({ ...comp, sig, name, initialItem: row.id })}>
          {holder && <ChampionIcon unitId={holder.id} src={iconOf(holder.id)} name={nameOf(holder.id)} size={32} />}
          <span className="ip-comp-info">
            <b>{name}</b>
            <small>{holder
              ? <>{nameOf(holder.id)} · {holder.n.toLocaleString()} of {item.n.toLocaleString()} <em>{(100 * share(entry)).toFixed(1)}%</em></>
              : item.n.toLocaleString() + " copies · Holder unavailable"}</small>
          </span>
          <Average value={sample(entry).avg} />
          <ChevronRight size={15} aria-hidden />
        </button>
      );
    })}
    {limit < matches.length && <button type="button" className="ip-more" onClick={() => setLimit(limit + 5)}>
      Show More Comps <ChevronDown size={15} aria-hidden />
    </button>}
    <p className="ip-note">Average placement covers {row.name}{active && " on " + nameOf(active)} in each comp. Share uses all copies of this item in that comp.</p>
  </>;
}

function ItemDetail({ row, stats, championMeta, onOpenComp, edit, craft }) {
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
          <div>Avg. Place<Average value={row.stat.avg_placement} /></div>
          <div>Top 4<strong style={{ color: metricColor("top4_rate", row.stat.top4_rate) }}>{(row.stat.top4_rate * 100).toFixed(1)}%</strong></div>
          <div>Boards<strong>{row.stat.n.toLocaleString()}</strong></div>
        </div>
      ) : <p>There aren’t enough boards to show placement for this recipe.</p>}
      <button className="ip-action" onClick={() => ready ? craft(row) : edit(row.missing, 1, row.id)}>
        {ready ? <Hammer size={15} /> : <Plus size={15} />}{action}
      </button>
      <ObservedComps row={row} stats={stats} championMeta={championMeta} onOpenComp={onOpenComp} />
    </section>
  );
}

function PlannerBoard({ components, recipes, stats, championMeta, onOpenComp, storageKey }) {
  const [have, setHave] = useState(() => readDraft(storageKey, components));
  const [built, setBuilt] = useState(() => readDraft(storageKey + ":built", recipes));
  const [previous, setPrevious] = useState(null);
  const [view, setView] = useState(() => lastView(storageKey + ":view", recipes));
  const { selected, tab, query } = view;
  const [compact, setCompact] = useState(false);
  const planner = useRef(null);
  const list = useRef(null);
  const reveal = useRef(false);
  const selectedRow = useRef(null);
  useEffect(() => saveDraft(storageKey, have), [storageKey, have]);
  useEffect(() => saveDraft(storageKey + ":built", built), [storageKey, built]);
  useEffect(() => saveDraft(storageKey + ":view", selected || tab || query ? view : {}),
    [storageKey, view]);
  useLayoutEffect(() => {
    // Measure before first paint so the desktop detail pane never overflows a phone.
    const element = planner.current;
    const resize = (width) => setCompact(width < 780);
    resize(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // A recipe action can collapse a long mobile list. Keep the result
  // in view without remounting its holder filter when the tab changes.
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const target = selectedRow.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [have, view]);

  const held = Object.values(have).reduce((a, b) => a + b, 0);
  const crafted = recipes.filter(r => built[r.id]);
  const rows = useMemo(() => {
    const all = recipes.map((r) => ({ ...r, missing: missingFrom(have, r.recipe), stat: stats.items?.[r.id] }));
    const byPlacement = (x, y) => (x.stat?.avg_placement ?? 99) - (y.stat?.avg_placement ?? 99);
    return {
      all: all.sort((x, y) => Number(!!built[y.id]) - Number(!!built[x.id])
        || (y.stat?.n || 0) - (x.stat?.n || 0)),
      ready: all.filter((r) => !r.missing.length).sort(byPlacement),
      close: all.filter((r) => r.missing.length === 1).sort(byPlacement),
    };
  }, [recipes, have, built, stats]);
  const currentTab = tab || (rows.ready.length ? "ready" : held ? "close" : "all");
  useLayoutEffect(() => { list.current.scrollTop = 0; }, [currentTab, query]);
  const term = query.trim();
  const matches = rows[currentTab].filter(r => !term || [r, ...r.recipe].some(i =>
    matchesSearch(i.name || i.id, term)));
  const single = matches.length === 1 && selected !== "";
  const active = matches.find(r => r.id === selected) || (!compact || single ? matches[0] : null);

  // The first recipe for a missing component has the best average placement
  // because the one-away list is sorted. Count each distinct recipe once.
  const gains = components.map((component) => ({
    ...component, unlocks: rows.close.filter((r) => r.missing[0].id === component.id),
  })).filter((g) => g.unlocks.length)
    .sort((a, b) => b.unlocks.length - a.unlocks.length ||
      (a.unlocks[0].stat?.avg_placement ?? 99) - (b.unlocks[0].stat?.avg_placement ?? 99))
    .slice(0, 4);

  function changeInventory(next, items, nextView = { selected: null, tab: null, query: "" }) {
    setPrevious({ have, built, view });
    setHave(next);
    setBuilt(items);
    setView(nextView);
  }
  function undoEdit() {
    setHave(previous.have);
    setBuilt(previous.built);
    setView(previous.view);
    setPrevious(null);
  }
  function edit(parts, delta, selection) {
    reveal.current = !!selection;
    // Keep an explicit search visible while the player adds individual parts.
    const keepSearch = term && (!selection || selection === active?.id);
    changeInventory(adjustCounts(have, parts, delta), built, {
      selected: selection || selected, tab: keepSearch && !selection ? "all" : null,
      query: keepSearch ? query : "",
    });
  }
  function craft(row) {
    reveal.current = true;
    changeInventory(adjustCounts(have, row.recipe, -1), adjustCounts(built, [row], 1),
      { selected: row.id, tab: "all", query });
  }
  function showBuilt(id) {
    reveal.current = true;
    setView({ selected: id, tab: "all", query: "" });
  }

  const details = active && <ItemDetail key={active.id} row={active} stats={stats} edit={edit}
                                         craft={craft} championMeta={championMeta} onOpenComp={onOpenComp} />;
  return (
    <div className="item-planner" ref={planner}>
      <section className="ip-panel ip-inventory">
        <div className="ip-header">
          <h2>Your Components <span>{held}</span></h2>
          <button disabled={!previous} onClick={undoEdit}>
            <Undo2 size={14} />Undo
          </button>
          <button disabled={!held && !crafted.length && !query && !tab && !selected} onClick={() => changeInventory({}, {})}>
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
        ) : !crafted.length && <p>Select components to see what you can build. Select the same one twice for a pair.</p>}
        {!!crafted.length && <div className="ip-built" role="group" aria-label="Built Items">
          <h3>Built Items</h3>
          {crafted.map(item => <div key={item.id}>
            <button type="button" onClick={() => showBuilt(item.id)} aria-label={"View Built " + item.name}>
              <ItemIcon src={item.icon} name={item.name} size={23} meta={item} />
              {item.name} × {built[item.id]}
            </button>
            <button type="button" onClick={() => changeInventory(have, adjustCounts(built, [item], -1), view)}
                    aria-label={"Remove Built " + item.name}><X size={14} /></button>
          </div>)}
        </div>}
        <span className="sr-only" role="status">
          {held} components, {rows.ready.length} ready to build, {rows.close.length} one away.
          {crafted.map(item => item.name + " × " + built[item.id]).join(", ")}
        </span>
      </section>

      <div className="ip-layout" data-compact={compact || undefined}>
        <section className="ip-panel ip-recipes">
          <div className="ip-tabs" role="group" aria-label="Filter Recipes">
            {Object.entries({ all: "All Recipes", ready: "Ready", close: "One Away" }).map(([id, label]) => (
              <button key={id} aria-pressed={currentTab === id}
                      onClick={() => setView({ tab: id, selected: null, query: "" })}>
                {label} <span>{rows[id].length}</span>
              </button>
            ))}
          </div>
          <label className="ip-search">
            <Search size={16} aria-hidden />
            <input type="search" aria-label="Search Recipes" placeholder="Item or Component"
                   value={query} onChange={(e) => setView({ tab, query: e.target.value, selected: null })} />
          </label>
          <div className="ip-subheading">
            <h3>{currentTab === "all" ? (crafted.length ? "Built Items First" : "Most Played") : currentTab === "ready" ? "Ready to Build" : "One Component Away"}</h3>
            <span>Avg. Place</span>
          </div>
          <div className="ip-rows scroll-thin" ref={list}>
            {matches.map((row) => {
              const open = active?.id === row.id;
              return <React.Fragment key={row.id}>
                <button ref={open ? selectedRow : null} className="ip-row" aria-label={row.name} aria-expanded={open}
                        onClick={() => setView({ ...view, selected: open && compact ? "" : row.id })}>
                  <ItemIcon src={row.icon} name={row.name} size={33} meta={row} />
                  <span>
                    <b>{row.name}{built[row.id] && <em> × {built[row.id]}</em>}</b>
                    <small>{currentTab === "close" ? "Needs " + row.missing[0].name :
                      row.stat ? row.stat.n.toLocaleString() + " Boards" : "No Sample"}</small>
                  </span>
                  <RecipePair recipe={row.recipe} />
                  <Average value={row.stat?.avg_placement} />
                  {compact && open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {compact && open && details}
              </React.Fragment>;
            })}
            {!matches.length && <div className="ip-empty">
              <p>{term ? "No matching recipes." : currentTab === "ready"
                ? "Add two matching components to complete a recipe."
                : held ? "No recipes are one component away." : "Select a component to see what pairs with it."}</p>
              <button onClick={() => setView({ tab: "all", selected: null, query: "" })}>Browse All Recipes</button>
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

export default function Planner({ stats, itemMeta, championMeta, onOpenComp, catalogLoading, onRetry }) {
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
  return <PlannerBoard key={storageKey} storageKey={storageKey} {...index} stats={stats} championMeta={championMeta} onOpenComp={onOpenComp} />;
}
