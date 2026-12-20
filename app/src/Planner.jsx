import RoundAdvice from "./RoundAdvice.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ArrowDownWideNarrow, Boxes, Check, ChevronDown, ChevronRight, Hammer, Loader2, Minus, PackageOpen, Plus,
  Search, Undo2, X,
} from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { matchesSearch, metricColor } from "./compRanking.js";
import { adjustCounts, componentList, craftCombination, inventoryView, missingFrom } from "./inventory.js";
import { buildUnlocks, carryOf, unlockState } from "./boardAdvice.js";
import { recipeGroups } from "./itemChoices.js";
import { craftAlternatives, craftTiming, sampleHolders } from "./craftAdvice.js";
import { ItemAdvice, RecipeCosts, SampleHolders } from "./CraftAdvice.jsx";
import { optimiseCombinations } from "./itemCombinations.js";
import { ItemCombination } from "./ItemCombination.jsx";
import { analyseLoadout, craftToDelay, itemReach } from "./itemFlex.js";
import ItemFlexibility from "./ItemFlexibility.jsx";
import RecommendedBuild from "./RecommendedBuild.jsx";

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

function ObservedComps({ row, stats, championMeta, onOpenComp, eligible, game }) {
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
    for (const comp of eligible) {
      const { sig } = comp;
      const use = comp.item_uses?.[row.id];
      if (!use?.n) continue;
      const observed = (use.holders || []).filter(h => h.id && h.n > 0);
      const reported = observed.filter(h => unlockState(h.id, game) !== "missed").sort((a, b) => b.n - a.n);
      if (observed.length && !reported.length) continue;
      for (const h of reported) totals.set(h.id, (totals.get(h.id) || 0) + h.n);
      comps.push({ sig, item: use, reported });
    }
    return { comps, holders: [...totals].sort((a, b) => b[1] - a[1]) };
  }, [eligible, game, row.id]);

  if (!comps.length) {
    return <p className="ip-note">No available comp has a reported match for {row.name}.</p>;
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
                onClick={() => onOpenComp({ ...comp, sig, name, initialItem: row.id, initialHolder: holder?.id })}>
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
  return componentList(adjustCounts(have, row.recipe, -1), components);
}

function ItemDetail({ row, stats, championMeta, onOpenComp, edit, craft, addBuilt, inventory, target, withMatches, choice, coverage, evidence, eligible, game }) {
  const ready = !row.missing.length;
  const action = ready ? "Use Components" :
    row.missing.length === 2 ? "Add Both Components" : "Complete with " + row.missing[0].name;
  const { have, components, built } = inventory;
  const left = ready && leftovers(row, have, components);
  const remaining = ready && adjustCounts(have, row.recipe, -1);
  const blocked = ready && choice && !choice.crafts.some(r => r.id === row.id)
    ? [...new Set(choice.crafts.filter(r => missingFrom(remaining, r.recipe).length).map(r => r.name))] : [];
  const nameOf = id => stats.champion_names?.[id] || championMeta[id]?.name || id;
  const statsContent = <>
    {withMatches && <h4 className="ip-scope">Across All Boards</h4>}
    {row.description && <p>{row.description}</p>}
    {row.stat ? (
      <div className="ip-metrics">
        <div>Avg. Place<Average value={row.stat.avg_placement} /></div>
        <div>Top 4<strong style={{ color: metricColor("top4_rate", row.stat.top4_rate) }}>{(row.stat.top4_rate * 100).toFixed(1)}%</strong></div>
        <div>Boards<strong>{row.stat.n.toLocaleString()}</strong></div>
      </div>
    ) : <p>There aren’t enough boards to show placement for this recipe.</p>}
    <ObservedComps eligible={eligible} game={game} row={row} stats={stats} championMeta={championMeta} onOpenComp={onOpenComp} />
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
          <button className="ip-action" data-ready={ready || undefined}
                  onClick={() => ready ? craft(row) : edit(row.missing, 1, row.id)}>
            {ready ? <Hammer size={15} /> : <Plus size={15} />}{action}
          </button>
          <button className="ip-owned" aria-label={"Add Built " + row.name}
                  title="Add a finished item without using components" onClick={() => addBuilt(row)}>
            <Plus size={14} />Already Built
          </button>
        </div>
      </div>
      {ready ? <p className="ip-outcome">{built[row.id] ? "Another copy · " : ""}<b>{left ? "Leaves " + left : "Uses all components"}</b>
        {blocked.length > 0 && <> · Crafting this first would block {blocked.join(" and ")} for {choice.comp.name}.</>}
      </p>
        : built[row.id] ? <p className="ip-outcome"><b className="ip-receipt"><Check size={14} />Built × {built[row.id]}</b> · Add components to plan another copy.</p>
        : row.missing.length === 1 && <p className="ip-outcome"><b>One Away</b> · Add {row.missing[0].name} to try this recipe.</p>}
      {!!coverage?.lineups && <p className="if-line">
        <b>{coverage.lineups} {coverage.lineups === 1 ? "Comp" : "Comps"}</b> · {coverage.holders} {coverage.holders === 1 ? "Holder" : "Holders"} in sampled lineups
      </p>}
      {target ? <p className="ip-target-note">{row.holder ? <>
        {!row.onCarry && <>No confirmed pairing with {target.carry}. </>}
        {nameOf(row.holder.id)} held <b>{row.holder.n.toLocaleString()} of {row.use.n.toLocaleString()}</b> {row.name} copies in {target.name}.
      </> : "No verified pairing for " + row.name + " in the featured " + target.name + " lineup."}</p>
        : ready && row.stat && <p className="ip-target-note">
          <b>{row.stat.avg_placement?.toFixed(2)}</b> average placement across {row.stat.n.toLocaleString()} boards with {row.name}.
        </p>}
      {evidence?.holders}
      {evidence?.costs}
      {withMatches ? <details className="ip-evidence" open={!evidence && !coverage?.lineups}>
        <summary>Item Stats &amp; Holders <ChevronDown size={14} /></summary>{statsContent}
      </details> : statsContent}
    </section>
  );
}

const cleanView = { selected: null, tab: null, query: "" };

function PlannerBoard({ available, inventory, game, stats, championMeta, itemMeta, onOpenComp, controls, renderResults, hasContext, comps: allComps, rank, contextComps }) {
  const { components, recipes, have, built, canUndo, commit, undo, view, setView } = inventory;
  const { selected, tab, query, compare } = view;
  // Keep links and pins resolvable even after the deadline. Use the same
  // eligible pool for single recipes, coverage, combinations and pivots.
  const comps = contextComps;
  const allowed = new Set(comps.map(comp => comp.sig));
  const targets = useMemo(() => allComps.map(comp => {
    const id = carryOf(comp);
    return { sig: comp.sig, name: comp.name, comp, carry: championMeta[id]?.name || stats.champion_names?.[id] };
  }).filter(t => t.carry).sort((a,b) => a.name.localeCompare(b.name)), [allComps, championMeta, stats]);
  const compared = targets.find(t => t.sig === compare);
  const conflict = compared && buildUnlocks(compared.comp, game).find(rule => rule.state === "missed");
  const target = conflict ? null : compared;
  const warning = useRef(null);
  const list = useRef(null);
  const reveal = useRef(false);
  const selectedRow = useRef(null);
  const result = useRef(null);
  const compareSelect = useRef(null);
  const [link, setLink] = useState(null);
  const [undone, setUndone] = useState(false);

  useEffect(() => {
    if (!undone) return;
    if (canUndo) { setUndone(false); return; }
    const timer = setTimeout(() => setUndone(false), 1300);
    return () => clearTimeout(timer);
  }, [undone, canUndo]);

  // Read links only once the recipe catalogue is available. A guide opened
  // from the Advisor can also link back while this component stays mounted.
  useEffect(() => {
    function openPlan() {
      const prefix = "#/advisor?";
      if (!location.hash.startsWith(prefix)) return;
      const params = new URLSearchParams(location.hash.slice(prefix.length));
      if (!params.has("item") && !params.has("compare")) return;
      const recipe = recipes.find(r => r.id === params.get("item"));
      const comp = targets.find(t => t.sig === params.get("compare"));
      setLink({ kind: params.has("item") ? "recipe" : "comp", found: !!(recipe || comp) });
      setView(recipe ? { selected: recipe.id, query: recipe.name, tab: "all", compare: "" }
        : { ...cleanView, compare: comp?.sig || "" });
      // A link selects a view, never adds items or replays on refresh.
      params.delete("item");
      params.delete("compare");
      history.replaceState(history.state, "", params.size ? prefix + params : "#/advisor");
    }
    openPlan();
    window.addEventListener("hashchange", openPlan);
    return () => window.removeEventListener("hashchange", openPlan);
  }, [recipes, targets, setView]);
  // A single recipe shortens the list on mobile. Focus the destination
  // after that list has reflowed so the item name stays visible.
  useEffect(() => {
    if (!link?.found) return;
    const recipe = link.kind === "recipe";
    const el = recipe ? result.current : warning.current || compareSelect.current;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: recipe ? "start" : "nearest" });
  }, [link]);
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
  const crafted = Object.keys(built).sort().map(id => recipes.find(r => r.id === id) ||
    { id, name: itemMeta[id]?.name || stats.item_names?.[id] || id, icon: itemMeta[id]?.icon || stats.item_icons?.[id] });
  const rows = useMemo(() => recipeGroups({ recipes, have, built, stats, comps, target }),
    [recipes, have, built, stats, comps, target]);
  const reach = useMemo(() => Object.fromEntries(recipes.map(row => [row.id, itemReach(comps, row.id)])),
    [recipes, comps]);
  const [flexible, setFlexible] = useState(false);
  const currentTab = tab || (rows.ready.length ? "ready" : held && !crafted.length ? "close" : "all");
  useLayoutEffect(() => { list.current.scrollTop = 0; }, [currentTab, query, target, flexible]);
  const term = query.trim();
  const matches = rows[currentTab].filter(r => !term || [r, ...r.recipe].some(i =>
    matchesSearch(i.name || i.id, term)));
  // A named target still puts usable recipes first. Within that group
  // use the wider sample to compare how many pivots each item leaves open.
  if (flexible) matches.sort((a, b) => Number(b.supported) - Number(a.supported)
    || reach[b.id].lineups - reach[a.id].lineups || reach[b.id].holders - reach[a.id].holders);
  const explicit = matches.find(r => r.id === selected);
  const preview = explicit || matches[0];
  const { previousCounts } = inventory;
  const allowPlan = held >= 4 && currentTab === "ready" && !term;
  const applied = !!(view.applied && previousCounts);
  const plans = useMemo(() => {
    if (!allowPlan && !applied) return [];
    // Reconstruct the receipt from the same Undo snapshot, without saving
    // stale names, icons or statistics in the player's draft.
    const before = applied ? inventoryView(previousCounts, components, stats, itemMeta) : { have, built };
    const ready = applied ? recipes.filter(r => !missingFrom(before.have, r.recipe).length) : rows.ready;
    return optimiseCombinations({ comps: contextComps, ready, have: before.have, built: before.built,
      itemMeta, targetSig: target?.sig });
  }, [allowPlan, applied, previousCounts, components, recipes, stats, itemMeta, have, built, rows, contextComps, target]);
  const choice = plans.find(p => p.key === view.planKey) || (applied ? null : plans[0]);
  const plan = explicit ? null : choice;
  // Keep the list stable while inspecting a single recipe from a plan.
  const planned = !applied && choice ? choice.crafts.map(r => r.id) : [];
  if (planned.length && !flexible) {
    const order = id => planned.includes(id) ? planned.indexOf(id) : planned.length;
    matches.sort((a, b) => order(a.id) - order(b.id));
  }
  useLayoutEffect(() => { if (plan) list.current.scrollTop = 0; }, [plan]);
  // Adding a second finished item should consider the whole inventory.
  // Only a deliberate recipe selection requires one particular item.
  const combine = !explicit && !term && !target && currentTab === "all" && crafted.length > 1;
  const focusId = !combine && preview && (!preview.missing.length || built[preview.id]) ? preview.id : null;
  const showPicks = !plan && !!(focusId || crafted.length || hasContext);
  const ranked = useMemo(() => showPicks ? rank(focusId, target) : [], [showPicks, rank, focusId, target]);
  const lead = ranked[0]?.match?.gear[0];
  const active = combine && lead ? matches.find(r => r.id === lead.id) : preview;
  const showDetails = !plan && !!(active && (!showPicks || focusId || combine || explicit || term || held || target));
  const singlePart = held === 1 && !showPicks && !plan;
  // The featured result already accounts for board context, held items and pinned comps.
  // A receipt or an unsupported recipe is not a new craft recommendation.
  const recommended = plan ? !applied : !!lead;
  const source = plan?.comp || ranked[0] || target?.comp;
  const craftId = focusId && !active?.missing.length ? focusId : null;
  const planFlex = useMemo(() => plans.map(p => analyseLoadout({
    source: p.comp, comps: contextComps, plan: p, itemMeta,
  })), [plans, contextComps, itemMeta]);
  const analysis = useMemo(() => {
    if (plan) return planFlex[plans.indexOf(plan)];
    if (source && (craftId || Object.keys(built).length)) {
      return analyseLoadout({ source, comps: contextComps, built, craftId, itemMeta });
    }
  }, [plan, planFlex, plans, source, contextComps, built, craftId, itemMeta]);
  const delay = useMemo(() => plan && !applied && craftToDelay({
    analysis, crafts: plan.crafts, comps: contextComps, itemMeta,
  }), [plan, applied, analysis, contextComps, itemMeta]);
  // The recipe being inspected can be unrelated to the ranked inventory.
  const excluded = showDetails && !focusId && !combine && active.missing.length ? active : null;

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

  function edit(parts, delta, selection) {
    reveal.current = !!selection;
    // Keep an explicit search visible while the player adds individual parts.
    const keepSearch = term && (selection ? selection === active?.id : !built[selected]);
    const next = adjustCounts(have, parts, delta);
    const keepSelection = (keepSearch || held + delta < 4) && (Object.keys(next).length || crafted.length);
    commit(next, built, {
      selected: selection || (keepSelection ? selected : null),
      tab: keepSearch && !selection ? "all" : null,
      query: keepSearch ? query : "",
    });
  }
  function craftPlan() {
    const next = craftCombination(have, built, plan.crafts);
    if (!next) return;
    reveal.current = true;
    commit(next.have, next.built, { ...cleanView, planKey: plan.key, applied: true });
  }
  function craft(row) {
    reveal.current = true;
    commit(adjustCounts(have, row.recipe, -1), adjustCounts(built, [row], 1),
      { selected: row.id, tab: "all", query });
  }
  function addBuilt(row) {
    reveal.current = true;
    const multiple = crafted.some(item => item.id !== row.id);
    commit(have, adjustCounts(built, [row], 1), multiple ? cleanView : { selected: null, tab: "all", query });
  }
  function showBuilt(id) {
    reveal.current = true;
    setView({ selected: id, tab: "all", query: "" });
  }

  const fallback = !!focusId && !plan && !lead;
  const nameOf = id => stats.champion_names?.[id] || championMeta[id]?.name || id;
  const iconOf = id => championMeta[id]?.icon || stats.champion_icons?.[id];
  const holders = showDetails ? sampleHolders(stats, active.id, game) : [];
  const candidate = holders.find(h => h.owned) || holders.find(h => !h.rule && !game.contested.includes(h.champion))
    || holders[0];
  const timing = !plan && focusId && craftTiming({
    held: !!built[focusId], holder: lead?.holder.id || candidate?.champion,
    target, game, nameOf, verified: !!lead,
  });
  const options = showDetails && !built[active.id] ? craftAlternatives(active, rows, have, target) : [];
  function previewRecipe(row) {
    setView({ selected: row.id, tab: row.missing.length ? "close" : "ready", query: "" });
    requestAnimationFrame(jumpToResult);
  }
  const evidence = {
    holders: !!holders.length && <SampleHolders key={active.id} {...{ holders, nameOf, iconOf }} />,
    costs: !!options.length && <RecipeCosts key={active.id} options={options} item={active.name} preview={previewRecipe} />,
  };
  const details = showDetails && <ItemDetail key={active.id} row={active} eligible={comps} game={game} evidence={!fallback && evidence}
    withMatches={showPicks} coverage={reach[active.id]} {...{ stats, inventory, target, edit, craft, addBuilt, championMeta, onOpenComp, choice }} />;
  return (
    <div className="item-planner">
      {link && !link.found && <div className="feed-message" role="status">
        The linked {link.kind} is unavailable in this sample.
        <button type="button" onClick={() => setLink(null)}>Dismiss</button>
      </div>}
      <section className="ip-panel ip-inventory">
        <div className="ip-header">
          <h2><PackageOpen size={18} aria-hidden />Your Components <span key={held}>{held}</span></h2>
          <button className="ip-undo" disabled={!canUndo} aria-label="Undo" data-undone={undone || undefined}
                  onClick={() => { undo(); setUndone(true); }}>
            {undone ? <><Check size={14} />Undone</> : <><Undo2 size={14} />Undo</>}
          </button>
          <button disabled={!held && !crafted.length && !query && !tab && !selected && !compare} onClick={() => commit({}, {}, { ...cleanView, compare: "" })}>
            <X size={15} />Clear
          </button>
        </div>
        <div className="ip-grid">
          {components.map((c) => (
            <button key={c.id} data-held={have[c.id] || undefined} onClick={() => edit([c], 1)}
                    aria-label={"Add " + c.name} title={c.name}>
              <ItemIcon src={c.icon} name={c.name} size={38} tap={false}
                        meta={c.meta?.description || c.meta?.stats?.length ? c.meta : null} />
              <span>{c.short}</span>
              {have[c.id] ? <b key={have[c.id]}>{have[c.id]}</b> : <Plus size={13} aria-hidden />}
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
            ) : !crafted.length && <p>Pick <b>2 components</b> for a recommended build or <b>4+</b> to compare combinations.</p>}
            {!!crafted.length && <div className="ip-built" role="group" aria-label="Built Items">
              <h3>Built Items</h3>
              {crafted.map(item => <div key={item.id}>
                <button type="button" disabled={!item.recipe} onClick={() => showBuilt(item.id)} aria-label={"View Built " + item.name}>
                  <ItemIcon src={item.icon} name={item.name} size={23} meta={item} />
                  {item.name} <b key={built[item.id]}>× {built[item.id]}</b>
                </button>
                <button type="button" onClick={() => commit(have, adjustCounts(built, [item], -1), selected === item.id && built[item.id] === 1 ? cleanView : { selected, tab, query })}
                        aria-label={"Remove Built " + item.name}><X size={14} /></button>
              </div>)}
            </div>}
          </div>
          {singlePart && <p className="ip-tip">Add a second component to see matching comps.</p>}
          {applied && plan && <button className="ip-jump ic-jump" type="button" onClick={jumpToResult}>
            <span aria-hidden className="ic-icons">{plan.crafts.slice(0, 3).map((r, i) =>
              <ItemIcon key={i} src={r.icon} size={24} name={r.name} plain />)}</span>
            View Crafted Items<ChevronDown size={16} aria-hidden />
          </button>}
        </div>
        <span className="sr-only" role="status">{undone && "Last change undone."}</span>
        <span className="sr-only" role="status">
          {held} components, {rows.ready.length} ready to build, {rows.close.length} one away.
          {crafted.map(item => item.name + " × " + built[item.id]).join(", ")}
          {plan && !applied && ("Suggested combination for " + plan.comp.name + ". " + plan.crafts.map(r => r.name).join(", "))}
          {timing && (timing.label + ". " + timing.reason + " ")}
          {!plan && lead && ((lead.held ? (game.owned.length ? "Item fit " : "Equip ") : timing?.wait ? "Planned item " : "Craft ") + (itemMeta[lead.id]?.name || stats.item_names?.[lead.id] || lead.id)
            + " for " + (stats.champion_names?.[lead.holder.id] || championMeta[lead.holder.id]?.name || lead.holder.id)
            + " in " + source.name + ".")}
        </span>
      </section>

      {conflict && <div className="feed-message" role="status" ref={warning} tabIndex={-1}>
        <span><b>{compared.name} excluded</b> · {conflict.name} · {conflict.requirement} Showing available comps instead.</span>
        <button type="button" onClick={() => setView({ compare: "" })}>Use All Comps</button>
      </div>}
      <RoundAdvice {...{ game, stats, championMeta, itemMeta, available, onOpenComp, plan }} best={source} />
      {recommended && <RecommendedBuild
        comp={source} timing={timing} explicit={explicit} ready={rows.ready} onDetails={jumpToResult}
        {...{ plan, plans, ranked, rank, target, inventory, analysis, game, delay,
          excluded, stats, championMeta, itemMeta, onOpenComp }} />}
      {fallback && <ItemAdvice row={active} comps={contextComps} onDetails={jumpToResult}
        clearTarget={() => setView({ compare: "", selected: focusId })}
        {...{ timing, target, holders, nameOf, evidence, onOpenComp }} />}

      {controls}
      <div className="ip-layout" data-combination={!!plan || undefined}>
        <section className="ip-panel ip-recipes">
          <div className="ip-sort">
            <h2><Boxes size={17} /> Recipes</h2>
            <label>Compare For
              <span className="ip-select">
                <select ref={compareSelect} aria-label="Compare For" value={compared?.sig || ""} onChange={e => {
                  setView({ compare: e.target.value, selected: null, tab: term ? "all" : null });
                }}>
                  <option value="">All Comps</option>
                  {targets.filter(t => allowed.has(t.sig) || t === compared).map(t =>
                    <option key={t.sig} value={t.sig} disabled={!allowed.has(t.sig)}>{t.name}{!allowed.has(t.sig) && " · Unavailable"}</option>)}
                </select>
                <ChevronDown size={14} />
              </span>
            </label>
          </div>
          <div className="ip-tabs" role="group" aria-label="Filter Recipes">
            {Object.entries({ all: "All Recipes", ready: "Ready", close: "One Away" }).map(([id, label]) => (
              <button key={id} aria-pressed={currentTab === id}
                      onClick={() => setView({ tab: id, selected: null, query: "" })}>
                {label} <span key={rows[id].length}>{rows[id].length}</span>
              </button>
            ))}
          </div>
          <label className="ip-search">
            <Search size={16} aria-hidden />
            <input type="search" aria-label="Search Recipes" placeholder="Item or Component"
                   value={query} onChange={(e) => setView({ tab: e.target.value ? "all" : null, query: e.target.value, selected: null })} />
          </label>
          <div className="ip-subheading if-order">
            <h3>{flexible ? "Comp Coverage" : currentTab === "all" ? (crafted.length ? "Built Items First" : target ? "All Recipes" : "Most Played") : currentTab === "ready" ? (plan ? "Single Recipes" : "Ready to Build") : "One Component Away"}</h3>
            <button type="button" className="if-sort" aria-pressed={flexible} onClick={() => setFlexible(!flexible)}>
              <ArrowDownWideNarrow size={14} aria-hidden />Most Flexible
            </button>
          </div>
          {flexible ? <p className="ip-order">{target && "Usable items first. "}A comp counts once if a champion in its lineup held the item.</p> :
            <p className="ip-order if-columns">
              <span>{target ? target.carry + " first" : "Recipe"}</span>
              <span>{target ? "Holder · Copies" : "Avg. Place"}</span>
            </p>}
          <div className="ip-rows scroll-thin" ref={list}>
            {matches.map((row) => {
              const open = showDetails && active?.id === row.id;
              const inPlan = !!plan && planned.includes(row.id);
              const left = currentTab === "ready" && leftovers(row, have, components);
              const holder = inPlan ? plan.crafts.find(r => r.id === row.id).holder : row.holder;
              return <button key={row.id} data-in-plan={inPlan || undefined} ref={open ? selectedRow : null} className="ip-row" aria-label={row.name} aria-expanded={open}
                        onClick={() => {
                          setView({ selected: row.id, planKey: applied ? null : choice?.key });
                          if (plan || result.current.getBoundingClientRect().top > list.current.getBoundingClientRect().top)
                            requestAnimationFrame(() => result.current?.scrollIntoView({ block: "start" }));
                        }}>
                  <ItemIcon src={row.icon} name={row.name} size={33} meta={row} />
                  <span>
                    <b>{row.name}{built[row.id] && <em> × {built[row.id]}</em>}</b>
                    <small>{inPlan ? "In This Combination" : currentTab === "close" ? "Needs " + row.missing[0].name :
                      currentTab === "ready" ? (left ? "Leaves " + left : "Uses all components") :
                      row.stat ? row.stat.n.toLocaleString() + " Boards" : "No Sample"}</small>
                  </span>
                  <RecipePair recipe={row.recipe} />
                  {flexible ? <strong className="if-reach">
                    {reach[row.id].lineups} {reach[row.id].lineups === 1 ? "Comp" : "Comps"}
                    <small>{reach[row.id].holders} {reach[row.id].holders === 1 ? "Holder" : "Holders"}</small>
                  </strong> : target ? <strong className="ip-count" data-carry={holder?.id === carryOf(target.comp) || undefined}>{holder ? <>
                    <small>{stats.champion_names?.[holder.id] || championMeta[holder.id]?.name || holder.id}</small>
                    {holder.n.toLocaleString()}
                  </> : "—"}</strong> :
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
          {plan && <ItemCombination {...{ plan, plans, planFlex, applied, components, game, analysis, delay, stats, championMeta, itemMeta, onOpenComp }}
            choose={planKey => setView({ planKey })} craft={craftPlan} done={() => setView(cleanView)} />}
          {explicit && !!plans.length && <button className="ip-action ic-back" type="button"
            onClick={() => {
              setView({ selected: null, planKey: view.planKey });
              requestAnimationFrame(jumpToResult);
            }}>Back to Combinations</button>}
          {allowPlan && !plans.length && !explicit && <p className="ip-panel ip-empty">
            No supported combination found {target ? "in " + target.name : "on one lineup"}. Try a single recipe or add another component.
          </p>}
          {details}
          {analysis && <ItemFlexibility delay={delay}
            {...{ analysis, game, stats, championMeta, itemMeta, onOpenComp }} />}
          {showPicks && !fallback && renderResults({ focusId, target, ranked, combine, analysis, excluded, recommended })}
          {!plan && !showPicks && !details && !singlePart && <p className="ip-panel ip-empty">Choose a recipe to see its holders and compatible comps.</p>}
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
    <RoundAdvice {...props} best={props.rank(null)[0]} />
    {(hasContext || inventory.items.length > 0) && renderResults({ ranked: props.rank(null) })}
  </>;
  return <PlannerBoard {...props} {...{ inventory, controls, renderResults, hasContext }} />;
}
