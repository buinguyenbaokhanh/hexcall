import React, { useEffect, useState } from "react";
import { Swords, Loader2 } from "lucide-react";
import Positioning from "./Positioning.jsx";
import { UnitsPane, ItemsPane, TraitsPane, StatsPane } from "./CompPanes.jsx";
import { TeamCodeButton } from "./TeamCodeButton.jsx";

export default function CompDetail({ comp, stats, traitMeta, itemMeta, championMeta, onOpenComp, apiBase, staticMode, sliceId, version }) {
  const [pane, setPane] = useState("positioning");
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const counters = stats.comp_versus?.[comp.sig] || [];
  const contested = stats.comp_contested?.[comp.sig] || [];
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

  const view = doc?.base;
  const baseline = stats.baseline_placement;

  const panes = [
    ["positioning", view?.lineup?.units?.some((id) => championMeta?.[id]?.attack_range > 0) ? "Positioning" : "Lineup"], ["units", "Units"], ["items", "Items"], ["traits", "Traits"],
    ["levels", "Levels"],
    counters.length ? ["counters", "Matchups"] : null,
    ["stats", "Stats"],
  ].filter(Boolean);

  const peak = Math.max(...(comp.levels || []).map((l) => l.pct), 0.0001);

  return (
    <div className="border-t comp-detail" style={{ borderColor: "var(--line)", background: "var(--bg)" }}>
      <div className="flex gap-1 px-3 pt-2 flex-wrap border-b" style={{ borderColor: "var(--line)" }}>
        {panes.map(([id, label]) => (
          <button key={id} onClick={() => setPane(id)} aria-pressed={pane === id}
                  className="text-[13px] font-medium px-2.5 py-2 border-b-2 transition-colors -mb-px"
                  style={{ borderColor: pane === id ? "var(--accent)" : "transparent",
                           color: pane === id ? "var(--accent)" : "var(--dim)" }}>
            {label}
          </button>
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
            {slug && <button className="underline ml-2" onClick={() => setAttempt((n) => n + 1)}>Retry</button>}
          </p>
        )}

        {!loading && view && pane === "units" && <UnitsPane view={view} baseline={baseline} />}
        {!loading && view && pane === "positioning" && <Positioning view={view} championMeta={championMeta} traitMeta={traitMeta} />}
        {!loading && view && pane === "items" && <ItemsPane view={view} itemMeta={itemMeta} baseline={baseline} />}
        {!loading && view && pane === "traits" && <TraitsPane view={view} traitMeta={traitMeta} baseline={baseline} />}
        {!loading && pane === "stats" && (
          <StatsPane view={view || {}} comp={comp} contested={contested} baseline={baseline} />
        )}

        {pane === "levels" && (
          <div>
            <div className="space-y-1">
              {(comp.levels || []).map((l) => (
                <div key={l.level} className="relative flex items-center gap-2.5 rounded-md px-2 py-1.5 overflow-hidden">
                  <span className="absolute inset-y-0 left-0 rounded-md"
                        style={{ width: `${(l.pct / peak) * 100}%`,
                                 background: "linear-gradient(90deg, color-mix(in srgb, var(--accent) 22%, transparent), transparent)" }} />
                  <span className="relative mono text-[12.5px] font-bold w-10" style={{ color: "var(--accent)" }}>
                    Lv{l.level}
                  </span>
                  <span className="relative mono text-[11px] flex-1" style={{ color: "var(--dim)" }}>
                    {(l.pct * 100).toFixed(1)}% of Boards
                  </span>
                  <span className="relative mono text-[13px] font-bold w-11 text-right">{l.avg}</span>
                </div>
              ))}
            </div>
            <p className="text-[10px] mt-2 leading-snug" style={{ color: "var(--muted)" }}>
              Where players finished, not when they levelled. The match API has no round
              timeline, so stage-by-stage levelling and early-board win rates can't be measured
              from it.
            </p>
          </div>
        )}

        {pane === "counters" && (
          <div>
            <div className="space-y-1">
              {counters.map((r) => {
                const wr = r.win_rate * 100;
                const good = wr >= 50;
                return (
                  <button key={r.comp} onClick={() => {
                            const t = stats.comps[r.comp];
                            if (t) onOpenComp({ sig: r.comp, name: stats.comp_names?.[r.comp] || r.comp, ...t });
                          }}
                          className="w-full flex items-center gap-2.5 rounded-lg border px-2.5 py-2 row-hover"
                          style={{ borderColor: "var(--line)" }}>
                    <Swords size={13} className="shrink-0" style={{ color: good ? "var(--signal)" : "var(--danger)" }} />
                    <span className="text-[12px] flex-1 min-w-0 truncate text-left">
                      {stats.comp_names?.[r.comp] || r.comp}
                    </span>
                    <span className="mono text-[10.5px] shrink-0" style={{ color: "var(--muted)" }}>
                      {r.games} shared lobbies
                    </span>
                    <span className="mono text-[13px] font-bold w-12 text-right shrink-0"
                          style={{ color: good ? "var(--signal)" : "var(--danger)" }}>
                      {wr.toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] mt-2 leading-snug" style={{ color: "var(--muted)" }}>
              How often this comp finished ahead when both were in the same lobby. Unlike
              comparing two averages, these boards faced the same eight players.
            </p>
          </div>
        )}

        <div className="detail-actions">
        <button onClick={() => onOpenComp(comp)}
                className="hc-control">
          Full Build Guide
        </button>
        {comp.team_code && <TeamCodeButton code={comp.team_code} />}
        <span>{comp.n.toLocaleString()} Boards{comp.stderr ? " · Avg. Place " + comp.avg_placement.toFixed(2) + " ± " + (comp.stderr * 1.96).toFixed(2) + " (95% CI)" : ""}</span>
        </div>
      </div>
    </div>
  );
}
