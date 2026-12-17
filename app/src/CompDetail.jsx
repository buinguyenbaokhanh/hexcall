import React, { useEffect, useMemo, useState } from "react";
import { reportedLevels } from "./compEvidence.js";
import { levelPlans } from "./levelPlans.js";
import { ArrowUpRight, BarChart3, LayoutGrid, Sparkles, Swords, Users } from "lucide-react";
import { buildUnlocks, carryOf } from "./boardAdvice.js";
import { FinalLevels, Matchups } from "./CompContext.jsx";
import QuickStart from "./QuickStart.jsx";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { LoadingDetail } from "./Loading.jsx";
import LineupTraits from "./LineupTraits.jsx";
import GuideTips from "./GuideTips.jsx";
import UnitsPane from "./UnitsPane.jsx";
import { ItemsPane, TraitsPane, StatsPane } from "./CompPanes.jsx";
import { CompCopyActions } from "./TeamCodeButton.jsx";

export default function CompDetail({ augmentMeta, initialItem, initialHolder, comp, stats, traitMeta, itemMeta, championMeta, onOpenComp, apiBase, staticMode, sliceId, version }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const slug = stats.comp_slugs?.[comp.sig];

  useEffect(() => {
    if (!slug || !sliceId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setDoc(null);
    const url = staticMode ? `${apiBase}/comps/${sliceId}/${slug}.json`
                           : `${apiBase}/comp/${sliceId}/${slug}`;
    fetch(version ? `${url}?v=${version}` : url).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) { setDoc(d); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [apiBase, staticMode, sliceId, slug, version, attempt]);

  return <CompPanels augmentMeta={augmentMeta} initialItem={initialItem} initialHolder={initialHolder} comp={comp} stats={stats} traitMeta={traitMeta} itemMeta={itemMeta}
                     championMeta={championMeta} onOpenComp={onOpenComp} view={doc?.base}
                     boardCode={comp.lineup_code} sliceId={sliceId} loading={loading} retry={slug && (() => setAttempt((n) => n + 1))} />;
}

const groups = [
  ["Quick Start", ["quick"], LayoutGrid],
  ["Units & Items", ["units", "items"], Users],
  ["Traits & Stats", ["traits", "stats", "levels"], BarChart3],
  ["Augments & Tips", ["augments"], Sparkles],
  ["Matchups & Pivots", ["counters"], Swords],
];
const labels = { units: "Units", items: "Items", traits: "Traits", stats: "Stats", levels: "Final Levels" };

export function CompPanels({ comp, stats, traitMeta = {}, itemMeta = {}, championMeta = {}, onOpenComp,
  augmentMeta, initialItem, initialHolder, initialLevel, initialPane, initialPlan, onCode, view, boardCode, sliceId, loading, retry, inGuide = false }) {
  const [pane, setPane] = useState(initialItem ? "items" : initialPane || "quick");
  const [item, setItem] = useState(initialItem);
  const [plan, setPlan] = useState(initialPlan || { level: initialLevel });
  const counters = stats.comp_versus?.[comp.sig] || [];
  const contested = stats.comp_contested?.[comp.sig] || [];
  const active = groups.find(([,ids]) => ids.includes(pane))[1];
  // Use the same sample in Quick Start, Stats and the final-level breakdown.
  // Missing results in an augment cut must not inherit the overall comp's finish.
  const total = view?.boards ?? comp.n;
  const levels = reportedLevels(comp, view);
  const commonFinish = levels.reduce((best, l) => !best || l.pct > best.pct ? l : best, null);
  // Keep the trait comparison on the same board as Quick Start, including
  // a custom swap or a level opened from the Advisor.
  const plans = useMemo(() => view ? levelPlans({ comp, view, championMeta }) : [], [comp, view, championMeta]);
  const current = plans.find(p => p.level === (plan.level || view?.lineup?.level))
    || plans.find(p => p.observed) || plans.at(-1);
  const option = plan.custom || current?.variants[plan.variant || 0] || current;
  const lineup = option?.ids || view?.lineup?.units;
  const shared = { comp, stats, view, championMeta, traitMeta, itemMeta };
  return <>
    {inGuide && pane !== "quick" && lineup && <LineupTraits sample={view} ids={lineup}
      championMeta={championMeta} traitMeta={traitMeta} mainTrait={comp.main_trait?.name}
      label={option && !option.observed ? "Selected Lineup Traits" : "Ranked Lineup Traits"} />}
    <div className="comp-detail">
      <div className="detail-tabs" role="group" aria-label="Build Guide">
        {groups.map(([label, ids, Icon]) => <button type="button" key={label} onClick={() => setPane(ids[0])}
          aria-pressed={ids.includes(pane)}><Icon size={15} aria-hidden />{label}</button>)}
        {comp.sig && carryOf(comp) && <a className="plan-items-link" href={"#/advisor?" + new URLSearchParams({ compare: comp.sig })}
          title={"Compare recipes for " + comp.name + " in Build Advisor"}>
          Plan Items <ArrowUpRight size={14} aria-hidden />
        </a>}
      </div>
      <div className="detail-body">
        {active.length > 1 && <div className="detail-subtabs">
          {active.map(id => <button type="button" key={id} onClick={() => setPane(id)}
            aria-pressed={id === pane}>{labels[id]}</button>)}
        </div>}
        {loading && pane !== "levels" && pane !== "counters" && <LoadingDetail pane={pane} />}
        {!loading && !view && pane === "quick" &&
          <BuildUnlocks rules={buildUnlocks(comp)} expanded />}
        {!loading && !view && !["counters","levels","stats"].includes(pane) &&
          <p className="text-[12px] py-4" style={{ color: "var(--dim)" }}>
            Build details are unavailable for this sample.
            {retry && <button className="underline ml-2" onClick={retry}>Retry</button>}
          </p>}
        {view && !loading && <>
          {pane === "quick" && <QuickStart {...shared} boardCode={boardCode} selection={plan} commonFinish={commonFinish}
              plans={plans} plan={current} option={option}
              onPlan={setPlan} onCode={onCode} onShowLevels={() => setPane("levels")} />}
          {pane === "units" && <UnitsPane {...shared} onPickItem={id => { setItem(id); setPane("items"); }} />}
          {pane === "items" && <ItemsPane {...shared} initialItem={initialItem} initialHolder={initialHolder} selectedItem={item} onItemChange={setItem} />}
          {pane === "traits" && <TraitsPane {...shared} lineup={lineup} level={current?.level} />}
          {pane === "augments" && <GuideTips {...shared} augmentMeta={augmentMeta} />}
        </>}
        {!loading && pane === "stats" && <StatsPane {...shared} view={view || {}} contested={contested} commonFinish={commonFinish} />}
        {pane === "levels" && <FinalLevels levels={levels} total={total} view={view} championMeta={championMeta} />}
        {pane === "counters" && <Matchups {...shared} counters={counters} onOpenComp={onOpenComp} />}
        {!inGuide && <div className="detail-actions">
          <button className="hc-control" onClick={() => onOpenComp({...comp, initialLevel:plan.level, initialPlan:plan,
            initialItem:pane === "items" ? item : undefined, initialHolder:pane === "items" && item === initialItem ? initialHolder : undefined,
            initialPane:pane})}>Full Build Guide</button>
          <CompCopyActions comp={comp} sliceId={sliceId} linkOnly={pane === "quick" && !!view?.lineup} />
          <span>{comp.n.toLocaleString()} Ranked Boards</span>
        </div>}
      </div>
    </div>
  </>;
}
