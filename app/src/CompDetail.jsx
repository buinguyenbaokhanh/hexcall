import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { FinalLevels, Matchups, QuickPicks } from "./CompContext.jsx";
import Positioning from "./Positioning.jsx";
import UnitsPane from "./UnitsPane.jsx";
import { ItemsPane, TraitsPane, StatsPane } from "./CompPanes.jsx";
import { CompCopyActions } from "./TeamCodeButton.jsx";

export default function CompDetail({ comp, stats, traitMeta, itemMeta, championMeta, onOpenComp, apiBase, staticMode, sliceId, version }) {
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

  return <CompPanels comp={comp} stats={stats} traitMeta={traitMeta} itemMeta={itemMeta}
                     championMeta={championMeta} onOpenComp={onOpenComp} view={doc?.base}
                     boardCode={comp.lineup_code} sliceId={sliceId} loading={loading} retry={slug && (() => setAttempt((n) => n + 1))} />;
}

export function CompPanels({ comp, stats, traitMeta, itemMeta, championMeta, onOpenComp,
                             view, boardCode, sliceId, loading, retry, inGuide = false }) {
  const [pane, setPane] = useState("positioning");
  const counters = stats.comp_versus?.[comp.sig] || [];
  const contested = stats.comp_contested?.[comp.sig] || [];
  const panes = [
    ["positioning", view?.lineup?.units?.some((id) => championMeta?.[id]?.attack_range > 0) ? "Positioning" : "Lineup"], ["units", "Units"], ["items", "Items"], ["traits", "Traits"],
    ["levels", "Levels"],
    counters.length ? ["counters", "Matchups"] : null,
    ["stats", "Stats"],
  ].filter(Boolean);

  return (
    <div className="comp-detail">
      <div className="detail-tabs">
        {panes.map(([id, label]) => (
          <button type="button" key={id} onClick={() => setPane(id)} aria-pressed={pane === id}>{label}</button>
        ))}
      </div>

      <div className="p-3.5">
        {loading && (
          <p className="flex items-center gap-2 text-[12px] py-4" style={{ color: "var(--dim)" }}>
            <Loader2 size={13} className="animate-spin" /> Loading Detail
          </p>
        )}

        {!loading && !view && pane !== "counters" && pane !== "levels" && pane !== "stats" && (
          <p className="text-[12px] py-4" style={{ color: "var(--dim)" }}>
            Build details are unavailable for this sample.
            {retry && <button className="underline ml-2" onClick={retry}>Retry</button>}
          </p>
        )}

        {!loading && view && pane === "units" && <UnitsPane view={view} championMeta={championMeta} itemMeta={itemMeta} />}
        {!loading && view && pane === "positioning" && <>
          <Positioning view={view} boardCode={boardCode} championMeta={championMeta} traitMeta={traitMeta} />
          <QuickPicks view={view} championMeta={championMeta} itemMeta={itemMeta} />
        </>}
        {!loading && view && pane === "items" && <ItemsPane championMeta={championMeta} view={view} itemMeta={itemMeta} />}
        {!loading && view && pane === "traits" && <TraitsPane championMeta={championMeta} view={view} traitMeta={traitMeta} />}
        {!loading && pane === "stats" && (
          <StatsPane view={view || {}} comp={comp} contested={contested} />
        )}

        {pane === "levels" && <FinalLevels levels={comp.levels} view={view} championMeta={championMeta} />}
        {pane === "counters" && <Matchups counters={counters} comp={comp} stats={stats}
                                          championMeta={championMeta} onOpenComp={onOpenComp} />}

        {!inGuide && <div className="detail-actions">
          <button onClick={() => onOpenComp(comp)} className="hc-control">Full Build Guide</button>
          <CompCopyActions comp={comp} sliceId={sliceId} />
          <span>{comp.n.toLocaleString()} Boards{comp.stderr ? " · Avg. Place " + comp.avg_placement.toFixed(2) + " ± " + (comp.stderr * 1.96).toFixed(2) + " (95% CI)" : ""}</span>
        </div>}
      </div>
    </div>
  );
}
