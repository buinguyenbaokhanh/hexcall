import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, Boxes, ChevronDown, ChevronRight, Hammer, Loader2, Minus, Plus,
  Search, Undo2, X,
} from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { matchesSearch, metricColor } from "./compRanking.js";
import { adjustCounts, missingFrom } from "./inventory.js";
import "./planner.css";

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
      compare: typeof view?.compare === "string" ? view.compare : "",
      tab: ["all", "ready", "close"].includes(view?.tab) ? view.tab : null,
      selected: recipes.some(r => r.id === view?.selected) ? view.selected : null,
      query: typeof view?.query === "string" ? view.query : "",
    };
  } catch {
    return { tab: null, selected: null, query: "" };
  }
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

function leftovers(row, have, components) {
  const remaining = adjustCounts(have, row.recipe, -1);
  return components.filter(c => remaining[c.id]).map(c =>
    c.short + (remaining[c.id] > 1 ? " × " + remaining[c.id] : "")).join(", ");
}

function ItemDetail({ row, stats, championMeta, onOpenComp, edit, craft, addBuilt, inventory, readyRows, target, withMatches }) {
  const ready = !row.missing.length;
  const action = ready ? "Use Components" :
    row.missing.length === 2 ? "Add Both Components" : "Complete with " + row.missing[0].name;
  const { have, components, built } = inventory;
  const left = ready && leftovers(row, have, components);
  const remaining = ready && adjustCounts(have, row.recipe, -1);
  const trade = ready && readyRows.find(other => other.id !== row.id && missingFrom(remaining, other.recipe).length);
  const statsContent = <>
    {row.description && <p>{row.description}</p>}
    {row.stat ? (
      <div className="ip-metrics">
        <div>Avg. Place<Average value={row.stat.avg_placement} /></div>
        <div>Top 4<strong style={{ color: metricColor("top4_rate", row.stat.top4_rate) }}>{(row.stat.top4_rate * 100).toFixed(1)}%</strong></div>
        <div>Boards<strong>{row.stat.n.toLocaleString()}</strong></div>
      </div>
    ) : <p>There aren’t enough boards to show placement for this recipe.</p>}
    <ObservedComps row={row} stats={stats} championMeta={championMeta} onOpenComp={onOpenComp} />
  </>;
  return (
    <section className="ip-detail ip-panel" aria-label={row.name + " Details"}>
      <div className="ip-detail-name">
        <ItemIcon src={row.icon} name={row.name} size={44} meta={row} />
        <div>
          <h3>{row.name}</h3>
          <p>{row.recipe.map(c => c.name).join(" + ")}</p>
        </div>
        <div className="ip-item-actions">
          <button className="ip-action" onClick={() => ready ? craft(row) : edit(row.missing, 1, row.id)}>
            {ready ? <Hammer size={15} /> : <Plus size={15} />}{action}
          </button>
          <button className="ip-owned" aria-label={"Add Built " + row.name}
                  title="Add a finished item without using components" onClick={() => addBuilt(row)}>
            <Plus size={14} />Already Built
          </button>
        </div>
      </div>
      {ready ? <p className="ip-outcome"><b>{left ? "Leaves " + left : "Uses all components"}</b>
        {trade && <> · {trade.name} would need another {missingFrom(remaining, trade.recipe)[0].name}.</>}</p>
        : built[row.id] ? <p className="ip-outcome"><b>Built × {built[row.id]}</b> · Add components to plan another copy.</p>
        : row.missing.length === 1 && <p className="ip-outcome"><b>One Away</b> · Add {row.missing[0].name} to try this recipe.</p>}
      {target && <p className="ip-target-note">{row.holder ? <>
        {target.carry} held <b>{row.holder.n.toLocaleString()} of {row.use.n.toLocaleString()}</b> reported {row.name} copies in {target.name}.
      </> : "No copies reported on " + target.carry + " in this comp."}</p>}
      {withMatches ? <details className="ip-evidence">
        <summary>Item Stats &amp; Holders <ChevronDown size={14} /></summary>{statsContent}
      </details> : statsContent}
    </section>
  );
}

const cleanView = { selected: null, tab: null, query: "" };

function PlannerBoard({ inventory, stats, championMeta, itemMeta, onOpenComp, controls, renderResults, hasContext, comps, rank }) {
  const { components, recipes, storageKey, have, built, canUndo, commit, undo } = inventory;
  const [view, setView] = useState(() => lastView(storageKey + ":view", recipes));
  const { selected, tab, query } = view;
  const [compare, setCompare] = useState(view.compare || "");
  const targets = useMemo(() => comps.map(c => {
    const id = c.profile?.carry || c.board?.find(u => u.carry)?.id;
    return { sig: c.sig, name: c.name, id, carry: championMeta[id]?.name || stats.champion_names?.[id], uses: c.item_uses };
  }).filter(t => t.carry).sort((a,b) => a.name.localeCompare(b.name)), [comps, championMeta, stats]);
  const target = targets.find(t => t.sig === compare);
  const list = useRef(null);
  const reveal = useRef(false);
  const selectedRow = useRef(null);
  const result = useRef(null);
  useEffect(() => saveDraft(storageKey + ":view", selected || tab || query || compare ? { ...view, compare } : {}),
    [storageKey, view, compare]);
  // A recipe action can collapse a long mobile list. Keep the result
  // in view without remounting its holder filter when the tab changes.
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const button = selectedRow.current;
    if (button && list.current) list.current.scrollTop += button.getBoundingClientRect().top - list.current.getBoundingClientRect().top;
    result.current?.scrollIntoView({ block: "nearest" });
  }, [have, view]);

  const held = Object.values(have).reduce((a, b) => a + b, 0);
  const crafted = Object.keys(built).map(id => recipes.find(r => r.id === id) ||
    { id, name: itemMeta[id]?.name || stats.item_names?.[id] || id, icon: itemMeta[id]?.icon || stats.item_icons?.[id] });
  const rows = useMemo(() => {
    const all = recipes.map(r => {
      const use = target?.uses?.[r.id];
      const holder = use?.holders?.find(h => h.id === target.id);
      return { ...r, missing: missingFrom(have, r.recipe), stat: stats.items?.[r.id], use, holder };
    });
    const byPlacement = (x, y) => (x.stat?.avg_placement ?? 99) - (y.stat?.avg_placement ?? 99);
    const byCarry = (x, y) => (y.holder?.n || 0) - (x.holder?.n || 0);
    all.sort((x, y) => Number(!!built[y.id]) - Number(!!built[x.id])
      || byCarry(x,y) || (y.stat?.n || 0) - (x.stat?.n || 0));
    return {
      all,
      ready: all.filter(r => !r.missing.length).sort((x,y) => byCarry(x,y) || byPlacement(x,y)),
      close: all.filter(r => r.missing.length === 1).sort((x,y) => byCarry(x,y) || byPlacement(x,y)),
    };
  }, [recipes, have, built, stats, target]);
  const currentTab = tab || (rows.ready.length ? "ready" : held ? "close" : "all");
  useLayoutEffect(() => { list.current.scrollTop = 0; }, [currentTab, query, target]);
  const term = query.trim();
  const matches = rows[currentTab].filter(r => !term || [r, ...r.recipe].some(i =>
    matchesSearch(i.name || i.id, term)));
  const explicit = matches.find(r => r.id === selected);
  const active = explicit || matches[0];
  const focusId = active && (!active.missing.length || built[active.id]) ? active.id : null;
  const showPicks = !!(focusId || crafted.length || hasContext);
  const showDetails = !!(active && (!showPicks || focusId || explicit || term || held || target));
  const singlePart = held === 1 && !showPicks;
  const ranked = useMemo(() => showPicks ? rank(focusId, target) : [], [showPicks, rank, focusId, target]);
  const firstMatch = focusId && ranked[0]?.match?.gear[0];
  const holderId = firstMatch?.holder.id;
  const holderName = stats.champion_names?.[holderId] || championMeta[holderId]?.name || holderId;
  function jumpToResult() {
    result.current?.focus({ preventScroll: true });
    result.current?.scrollIntoView({ block: "start" });
  }
  // One component can open several alternatives. Count each recipe once.
  const gains = components.map((component) => ({
    ...component, unlocks: rows.close.filter((r) => r.missing[0].id === component.id),
  })).filter((g) => g.unlocks.length)
    .sort((a, b) => b.unlocks.length - a.unlocks.length ||
      (a.unlocks[0].stat?.avg_placement ?? 99) - (b.unlocks[0].stat?.avg_placement ?? 99))
    .slice(0, 4);

  function changeInventory(next, items, nextView = cleanView) {
    commit(next, items);
    setView(nextView);
  }
  function undoEdit() {
    undo();
    setView(cleanView);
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
  function addBuilt(row) {
    reveal.current = true;
    changeInventory(have, adjustCounts(built, [row], 1), { selected: row.id, tab: "all", query });
  }
  function showBuilt(id) {
    reveal.current = true;
    setView({ selected: id, tab: "all", query: "" });
  }

  const details = showDetails && <ItemDetail key={active.id} row={active} readyRows={rows.ready}
    withMatches={showPicks} {...{ stats, inventory, target, edit, craft, addBuilt, championMeta, onOpenComp }} />;
  return (
    <div className="item-planner">
      <section className="ip-panel ip-inventory">
        <div className="ip-header">
          <h2>Your Components <span>{held}</span></h2>
          <button disabled={!canUndo} onClick={undoEdit}>
            <Undo2 size={14} />Undo
          </button>
          <button disabled={!held && !crafted.length && !query && !tab && !selected && !compare} onClick={() => { changeInventory({}, {}); setCompare(""); }}>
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
        <div className="ip-summary">
          <div className="ip-tray">
            {held ? (
              <div className="ip-remove">
                {components.filter((c) => have[c.id]).map((c) => (
                  <button key={c.id} onClick={() => edit([c], -1)} aria-label={"Remove " + c.name}>
                    <Minus size={14} />{c.short} × {have[c.id]}
                  </button>
                ))}
              </div>
            ) : !crafted.length && <p>Pick components to compare recipes and matching comps. Tap twice for a pair.</p>}
            {!!crafted.length && <div className="ip-built" role="group" aria-label="Built Items">
              <h3>Built Items</h3>
              {crafted.map(item => <div key={item.id}>
                <button type="button" disabled={!item.recipe} onClick={() => showBuilt(item.id)} aria-label={"View Built " + item.name}>
                  <ItemIcon src={item.icon} name={item.name} size={23} meta={item} />
                  {item.name} × {built[item.id]}
                </button>
                <button type="button" onClick={() => changeInventory(have, adjustCounts(built, [item], -1), view)}
                        aria-label={"Remove Built " + item.name}><X size={14} /></button>
              </div>)}
            </div>}
          </div>
          {singlePart && <p className="ip-tip">Add a second component to see matching comps.</p>}
          {firstMatch && <button className="ip-jump" type="button" onClick={jumpToResult}
              aria-label={"View " + active.name + " on " + holderName + " in " + ranked[0].name}>
            <ItemIcon src={active.icon} name={active.name} size={25} />
            <span>{active.name}</span>
            <ArrowRight size={14} aria-hidden />
            <ChampionIcon unitId={holderId} src={championMeta[holderId]?.icon || stats.champion_icons?.[holderId]}
                          name={holderName} size={25} />
            <span>{holderName}</span>
            <ChevronDown size={16} aria-hidden />
          </button>}
        </div>
        <span className="sr-only" role="status">
          {held} components, {rows.ready.length} ready to build, {rows.close.length} one away.
          {crafted.map(item => item.name + " × " + built[item.id]).join(", ")}
        </span>
      </section>

      {controls}
      <div className="ip-layout">
        <section className="ip-panel ip-recipes">
          <div className="ip-sort">
            <h2><Boxes size={17} /> Recipes</h2>
            <label>Compare For
              <span className="ip-select">
                <select aria-label="Compare For" value={target?.sig || ""} onChange={e => {
                  setCompare(e.target.value); setView(v => ({...v, selected: null}));
                }}>
                  <option value="">All Comps</option>
                  {targets.map(t => <option key={t.sig} value={t.sig}>{t.name}</option>)}
                </select>
                <ChevronDown size={14} />
              </span>
            </label>
          </div>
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
                   value={query} onChange={(e) => setView({ tab: e.target.value ? "all" : null, query: e.target.value, selected: null })} />
          </label>
          <div className="ip-subheading">
            <h3>{currentTab === "all" ? (crafted.length ? "Built Items First" : target ? "All Recipes" : "Most Played") : currentTab === "ready" ? "Ready to Build" : "One Component Away"}</h3>
            <span>{target ? "Copies on " + target.carry : "Avg. Place"}</span>
          </div>
          <div className="ip-rows scroll-thin" ref={list}>
            {matches.map((row) => {
              const open = showDetails && active?.id === row.id;
              return <button key={row.id} ref={open ? selectedRow : null} className="ip-row" aria-label={row.name} aria-expanded={open}
                        onClick={() => {
                          setView({ ...view, selected: row.id });
                          if (result.current.getBoundingClientRect().top > list.current.getBoundingClientRect().top)
                            requestAnimationFrame(() => result.current?.scrollIntoView({ block: "start" }));
                        }}>
                  <ItemIcon src={row.icon} name={row.name} size={33} meta={row} />
                  <span>
                    <b>{row.name}{built[row.id] && <em> × {built[row.id]}</em>}</b>
                    <small>{currentTab === "close" ? "Needs " + row.missing[0].name :
                      currentTab === "ready" ? (leftovers(row,have,components) ? "Leaves " + leftovers(row,have,components) : "Uses all components") :
                      row.stat ? row.stat.n.toLocaleString() + " Boards" : "No Sample"}</small>
                  </span>
                  <RecipePair recipe={row.recipe} />
                  {target ? <strong className="ip-count">{row.holder?.n.toLocaleString() || "—"}</strong> :
                    <Average value={row.stat?.avg_placement} />}
                  <ChevronRight size={16} />
                </button>;
            })}
            {!matches.length && <div className="ip-empty">
              <p>{term ? "No matching recipes." : currentTab === "ready"
                ? "Add two matching components to complete a recipe."
                : held ? "No recipes are one component away." : "Select a component to see what pairs with it."}</p>
              <button onClick={() => setView({ tab: "all", selected: null, query: "" })}>Browse All Recipes</button>
            </div>}
          </div>
          {gains.length > 0 && <details className="ip-gains">
            <summary>Carousel Priorities <ChevronDown size={15} /></summary>
            <p>Each component shows how many recipes it unlocks and the first one in your current ranking.</p>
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
          </details>}
        </section>
        <div ref={result} className="ip-result" tabIndex={-1}>
          {details}
          {showPicks && renderResults({ focusId, target, ranked })}
          {!showPicks && !details && !singlePart && <p className="ip-panel ip-empty">Choose a recipe to see its holders and compatible comps.</p>}
        </div>
      </div>
    </div>
  );
}

export default function Planner({ inventory, itemsLoading, retryItems, controls, renderResults, hasContext, ...props }) {
  if (!inventory.recipes.length) return <>
    <div className="item-planner ip-panel ip-empty" role="status">
      {itemsLoading ? <p><Loader2 className="inline animate-spin" size={16} /> Loading Recipes…</p> : <>
        <p>Recipes are unavailable for this sample.</p>
        {retryItems && <button onClick={() => retryItems()}>Retry</button>}
      </>}
    </div>
    {controls}
    {(hasContext || inventory.items.length > 0) && renderResults({ ranked: props.rank(null) })}
  </>;
  return <PlannerBoard {...props} {...{ inventory, controls, renderResults, hasContext }} />;
}
