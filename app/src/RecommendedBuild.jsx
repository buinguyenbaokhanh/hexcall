import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, GitCompareArrows, Sparkles } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { CompName, Playstyle } from "./CompLabels.jsx";
import { compRate, sampleEvidence } from "./compEvidence.js";
import { metricColor } from "./compRanking.js";
import { adjustCounts, componentList } from "./inventory.js";
import { Timing } from "./CraftAdvice.jsx";
import BuildExplanation from "./BuildExplanation.jsx";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { buildUnlocks } from "./boardAdvice.js";
import "./recommended-build.css";

function Results({ comp }) {
  const top4 = compRate(comp, "top4_rate");
  const { label, caution } = sampleEvidence(comp);
  return <span className="rb-results" role="group" aria-label="Comp Results" aria-description={caution || undefined}>
    <span><small>Avg. Place</small><b style={{ color: metricColor("avg_placement", comp.avg_placement) }}>
      {comp.avg_placement?.toFixed(2) ?? "—"}
    </b></span>
    <span><small>Top 4 Rate</small><b style={{ color: metricColor("top4_rate", top4) }}>
      {Number.isFinite(top4) ? (100 * top4).toFixed(1) + "%" : "—"}
    </b></span>
    <span><small>Final Boards</small><b>{comp.n?.toLocaleString() ?? "—"}</b></span>
    <small className="rb-scope">Across Comp Variants{label && <> · <span title={caution}>{label}</span></>}</small>
  </span>;
}

// Only rank other craftable recipes when the player opens the comparison.
// A pinned comp applies to those recipes too. Browsing never spends an item.
function Alternatives({ recipes, rank, target, others, plans, select, onOpenComp, unit, item, components, have }) {
  const crafts = recipes.map(row => ({ row, comp: rank(row.id, target)[0] }))
    .filter(({ comp }) => comp?.match.gear.length);
  function option(comp, rows, action, choose, key, remaining) {
    const left = remaining && componentList(remaining, components);
    return <button key={key} type="button" className="rb-option" onClick={choose}>
      <span>
        {rows.map((row, i) => <strong key={i}>{item(row.id)} → {unit(row.holder.id)}</strong>)}
        <span><CompName comp={comp} />{remaining && (left ? " · Leaves " + left : " · Uses all components")}</span>
      </span>
      <Results comp={comp} />
      <span>{action}<ArrowUpRight size={15} aria-hidden /></span>
    </button>;
  }
  return <>
    {!!plans.length && <h3>Other Combinations</h3>}
    {plans.map(p => option(p.comp, p.crafts, "Preview",
      () => select({ selected: null, planKey: p.key }), p.key, p.left))}
    {!!crafts.length && <h3>Other Ready Recipes</h3>}
    {crafts.map(({ row, comp }) => option(comp, comp.match.gear, "Preview",
      () => select({ selected: row.id, tab: "ready", query: "" }), row.id, adjustCounts(have, row.recipe, -1)))}
    {!!others.length && <h3>Other Comps for Your Items</h3>}
    {others.map(c => option(c, c.match.gear, "View Build", () => onOpenComp(c), c.sig))}
    {!plans.length && !crafts.length && !others.length && <p>No other supported builds for these items.</p>}
  </>;
}

export default function RecommendedBuild({ comp, timing, plan, plans, ranked, ready, rank, target,
  inventory, explicit, onDetails, onOpenComp, stats, itemMeta, championMeta, game, analysis, delay, excluded }) {
  const [compare, setCompare] = useState(false);
  const compareId = useId();
  const toggle = useRef(null);
  const card = useRef(null);
  const panel = useRef(null);
  const { components, have, built, setView } = inventory;
  const unit = id => stats.champion_names?.[id] || championMeta[id]?.name || id;
  const item = id => itemMeta[id]?.name || stats.item_names?.[id] || id;
  const short = id => components.find(c => c.id === id)?.short || item(id);
  const assignments = plan ? plan.crafts : comp.match.gear;
  const unlocks = buildUnlocks(comp, game, assignments.map(row => row.holder.id));
  const first = assignments[0];
  const recipe = itemMeta[first.id]?.recipe || [];
  const remaining = plan ? plan.left : first.held ? have : adjustCounts(have, recipe, -1);
  const spare = componentList(remaining, components);
  const alternatives = plan ? plans.filter(p => p.key !== plan.key) : [];
  const others = plan ? [] : ranked.slice(1, 3);
  const recipes = plan ? [] : ready.filter(r => r.id !== first.id && r.supported && !built[r.id]).slice(0, 2);
  const canCompare = !!(alternatives.length || others.length || recipes.length);
  const row = comp.match?.row;
  const later = game.owned.length && row && (row.rules.length || row.levelGap
    || row.missingGold || row.retained < .5 || row.moves.some(m => m.kind === "blocked"));
  const heading = plan && plan !== plans[0] ? "Alternative Build" : target ? "Target Build"
    : explicit && !first.held ? "Selected Build" : later ? "Future Item Fit" : "Recommended Build";
  const summary = !plan && assignments.length === 1 && first.holder.n && first.n
    ? unit(first.holder.id) + " held " + Math.round(first.holder.n * 1000 / first.n) / 10 + "% of "
      + item(first.id) + " copies in this comp." : null;

  useLayoutEffect(() => {
    if (!compare) return;
    // Keep the original build in view unless a long loadout pushes the first alternative off screen.
    card.current?.scrollIntoView({ block: "start" });
    panel.current?.querySelector(".rb-option")?.scrollIntoView({ block: "nearest" });
  }, [compare]);

  function select(next) {
    setView(next);
    setCompare(false);
    toggle.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "start" });
  }

  return <section ref={card} className="recommended-build" aria-label="Recommended Build">
    <div className="rb-body">
      <h2><Sparkles size={17} aria-hidden />{heading}</h2>
      <div className="rb-comp">
        <strong><CompName comp={comp} /></strong><Playstyle comp={comp} />
      </div>
      <button className="ip-jump rb-pick" type="button" onClick={onDetails}
        aria-label={"View details for " + assignments.map(row => item(row.id) + " on " + unit(row.holder.id)).join(", ")}
        title={plan ? "View Combination" : "View Recipe & Item Details"}>
        {assignments.map((row, i) => <span className="rb-pair" key={i}>
          <ItemIcon plain src={itemMeta[row.id]?.icon || stats.item_icons?.[row.id]} name={item(row.id)} size={42} />
          <span><small>{row.held ? (game.owned.length ? "Item Fit" : "Equip") : timing?.wait && !timing.unlock ? "Hold" : "Craft"}</small><strong>{item(row.id)}</strong></span>
          <ArrowRight size={19} aria-hidden />
          <ChampionIcon src={championMeta[row.holder.id]?.icon || stats.champion_icons?.[row.holder.id]}
            name={unit(row.holder.id)} size={42} />
          <span><small>{unlocks.some(rule => rule.id === row.holder.id) ? "If Unlocked" : game.owned.length ? "Target Holder" : "Give To"}</small><strong>{unit(row.holder.id)}</strong></span>
        </span>)}
        <ChevronDown size={16} aria-hidden />
      </button>
      <Results comp={comp} />
      <div className="rb-spare">
        {timing?.unlock && <><b>{timing.label}</b><span>·</span></>}
        {plan ? plan.crafts.length + " crafts" : first.held ? "Already built" : recipe.map(c => short(c.id)).join(" + ")}
        <span>·</span>
        {spare ? <>Leaves <b>{spare}</b></> : first.held ? "No loose components" : "Uses all components"}
      </div>
      <BuildUnlocks rules={unlocks} />
      <div className="rb-actions">
        {canCompare && <button type="button" className="rb-compare" ref={toggle}
          aria-expanded={compare} aria-controls={compareId} onClick={() => setCompare(!compare)}>
          <GitCompareArrows size={16} aria-hidden />Compare Alternatives
        </button>}
        <button className="rb-open" type="button" aria-haspopup="dialog" onClick={() => onOpenComp(comp)}>
          View Build<ArrowUpRight size={16} aria-hidden />
        </button>
      </div>
    </div>
    {timing && !first.held && !timing.unlock && <Timing timing={timing} />}
    <div ref={panel} id={compareId} className="rb-alternatives" hidden={!canCompare || !compare}>
      {canCompare && compare && <Alternatives plans={alternatives}
        {...{ recipes, rank, target, others, select, onOpenComp, unit, item, components, have }} />}
    </div>
    <BuildExplanation key={plan?.key || comp.sig + first.id} runnerUp={plan ? undefined : ranked[1]}
      {...{ comp, plan, analysis, game, delay, excluded, stats, itemMeta, championMeta, summary }} />
  </section>;
}
