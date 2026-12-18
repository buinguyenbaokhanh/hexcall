import { metricColor, playstyle } from "./compRanking.js";
import { compRate, modalTrait, sampleEvidence } from "./compEvidence.js";
import { sampleConfidence } from "./rankingStats.js";
import React, { useState, useEffect, useMemo } from "react";
import { AlertTriangle, Star } from "lucide-react";
import { LoadingDetail } from "./Loading.jsx";
import { ChampionIcon, ItemButton, AugmentIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { CompPanels } from "./CompDetail.jsx";
import { pct } from "./table.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { EntryHover } from "./Pairings.jsx";

// Fallback label for an id with no resolved name. Set ids carry their set in
// one of three shapes -- "TFT17_Akali", and from Set 18 "DA_18_Alistar" or
// "DA_Vi18" -- so strip whichever is there.
const short = (id = "") => id
  .replace(/^TFT\d*_(Item_)?/, "")
  .replace(/^DA_\d+_/, "")
  .replace(/^DA_([A-Za-z]+?)\d+(?=_|$)/, "$1")
  .replace(/^DA_/, "")
  .replace(/([a-z0-9])([A-Z])/g, "$1 $2");

const RARITY = { Silver: "#9FB0C4", Gold: "#F0B429", Prismatic: "#8FE3D2" };
const RARITY_ORDER = ["Silver", "Gold", "Prismatic"];

function placementColor(v, baseline) {
  if (v < baseline - 0.15) return "var(--signal)";
  if (v > baseline + 0.15) return "var(--danger)";
  return "var(--text)";
}

function Section({ title, note, children }) {
  return (
    <section>
      <h4 className="display text-[13px] font-semibold mb-2.5" style={{ color: "var(--dim)" }}>
        {title}
      </h4>
      {children}
      {note && <p className="text-[10.5px] mt-2 leading-relaxed" style={{ color: "var(--muted)" }}>{note}</p>}
    </section>
  );
}

/**
 * Build detail for one comp.
 *
 */
export default function CompBuild({
  apiBase, staticMode, sliceId, slug, selectedAugments, augmentNames,
  augmentIcons = {}, itemMeta = {}, traitMeta = {}, augmentMeta = {},
  compPairs = [], baseline, championMeta, version, comp, stats, onOpenComp, initialPane, initialLevel, initialItem, initialHolder, initialPlan, onCode,
}) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [lens, setLens] = useState("base");

  useEffect(() => {
    if (!slug || !sliceId) {
      setLoading(false);
      setError("missing");
      return;
    }
    let cancelled = false;
    setLoading(true); setError(null); setDoc(null);
    const url = staticMode
      ? `${apiBase}/comps/${sliceId}/${slug}.json`
      : `${apiBase}/comp/${sliceId}/${slug}`;
    fetch(version ? `${url}?v=${version}` : url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { if (!cancelled) { setDoc(d); setLoading(false); } })
      .catch((e) => { if (!cancelled) { setError(String(e.message || e)); setLoading(false); } });
    return () => { cancelled = true; };
  }, [apiBase, staticMode, sliceId, slug, version, attempt]);

  const availableCuts = useMemo(() => {
    if (!doc) return [];
    return selectedAugments.filter((a) => doc.by_augment?.[a]);
  }, [doc, selectedAugments]);

  useEffect(() => { setLens("base"); }, [slug]);

  const view = lens === "base" ? doc?.base : doc?.by_augment?.[lens];

  // Augments that measurably help this comp, bucketed by the rarity they're
  // offered at — which is the shape the augment-select screen presents.
  const augmentsByRarity = useMemo(() => {
    const out = { Silver: [], Gold: [], Prismatic: [], Unknown: [] };
    for (const p of compPairs) {
      if (p.lift_vs_comp >= 0) continue;  // only ones that help
      const meta = augmentMeta[p.augment] || {};
      (out[meta.rarity] || out.Unknown).push({
        id: p.augment,
        name: meta.name || augmentNames?.[p.augment] || short(p.augment),
        icon: meta.icon || augmentIcons?.[p.augment],
        description: meta.description,
        lift: p.lift_vs_comp,
        avg: p.avg_placement,
        n: p.n,
      });
    }
    for (const k of Object.keys(out)) {
      out[k].sort((a, b) => a.lift - b.lift);
      out[k] = out[k].slice(0, 5);
    }
    return out;
  }, [compPairs, augmentMeta, augmentNames, augmentIcons]);

  if (loading) return <LoadingDetail guide pane={initialItem ? "items" : initialPane} />;

  if (error) {
    return (
      <div className="flex items-start gap-2 text-[11.5px] rounded px-3 py-2.5 border"
           style={{ color: "var(--warn)", borderColor: "var(--warn)33", background: "color-mix(in srgb, var(--warn) 8%, transparent)" }}>
        <AlertTriangle size={13} className="mt-[2px] shrink-0" />
        <span>
          Build details are unavailable for this sample.
          {slug && <button className="underline ml-2" onClick={() => setAttempt((n) => n + 1)}>Retry</button>}
        </span>
      </div>
    );
  }

  if (!view) return null;

  const carry = view.carries?.[0];
  // Filtered builds use the selected augment's own units and levels.
  const targets = (view.units || []).filter(u => u.stars?.[3]?.pct >= .30).map(u => u.name || u.id);
  const planComp = lens === "base" && comp.profile ? comp : {
    ...comp,
    levels: view.level_curve, lineup_ids: view.lineup?.units, lineup_level: view.lineup?.level,
    profile: { carry: carry?.id, reroll: targets.length > 0, three_stars: targets },
  };
  const style = playstyle(planComp, championMeta);
  const confidence = sampleConfidence(view.boards);
  const overall = lens === "base" && comp.n === view.boards;
  const evidence = sampleEvidence({ n: view.boards, levels: view.level_curve ?? (overall ? comp.levels : []) });

  return (
    <div>
      {/* Augment lens switcher — see how the build changes when you actually
          hold each augment, not just the generic build. */}
      {availableCuts.length > 0 && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <span className="text-[11px] tracking-wider mr-1" style={{ color: "var(--dim)" }}>
            Build When Holding
          </span>
          <button onClick={() => setLens("base")}
                  className="text-[12.5px] px-2.5 py-1.5 rounded border transition-colors"
                  style={{
                    borderColor: lens === "base" ? "var(--accent)" : "var(--line)",
                    color: lens === "base" ? "var(--accent)" : "var(--dim)",
                  }}>
            Any Augment
          </button>
          {availableCuts.map((a) => {
            const cut = doc.by_augment[a];
            return (
              <button key={a} onClick={() => setLens(a)}
                      className="text-[12.5px] pl-1.5 pr-2.5 py-1 rounded border transition-colors flex items-center gap-2"
                      style={{
                        borderColor: lens === a ? "var(--accent)" : "var(--line)",
                        color: lens === a ? "var(--accent)" : "var(--dim)",
                      }}>
                <AugmentIcon src={augmentMeta[a]?.icon || augmentIcons[a]} name={augmentNames[a] || short(a)} size={22} />
                {augmentMeta[a]?.name || augmentNames[a] || short(a)}
                <span className="mono text-[11px] opacity-70">{cut.avg_placement}</span>
                {cut.carry_changed && <Star size={11} style={{ color: "var(--warn)" }} />}
              </button>
            );
          })}
        </div>
      )}

      {lens !== "base" && view.carry_changed && (
        <p className="text-[12.5px] mb-3 rounded px-2.5 py-2 border"
           style={{ color: "var(--warn)", borderColor: "var(--warn)33", background: "color-mix(in srgb, var(--warn) 7%, transparent)" }}>
          With this augment the most common carry changes to <strong>{short(carry?.name || carry?.id)}</strong>.
        </p>
      )}

      <dl className="build-overview">
        {[
          ["Carry", short(carry?.name || carry?.id || "—")],
          ["Playstyle", style || "—"],
          ["Final Boards", view.boards.toLocaleString()],
          ["Avg. Place", view.avg_placement.toFixed(2), metricColor("avg_placement", view.avg_placement)],
          ...(overall ? [
            ["Win Rate", pct(compRate(comp, "win_rate")), metricColor("win_rate", comp.win_rate)],
            ["Top 4 Rate", pct(compRate(comp, "top4_rate")), metricColor("top4_rate", comp.top4_rate)],
          ] : []),
        ].map(([label, value, color]) => (
          <div key={label}><dt>{label}</dt><dd style={{ color }}>{value}</dd></div>
        ))}
      </dl>
      <p className="build-scope">
        {evidence.label && <AlertTriangle size={14} aria-hidden />}
        <span>{lens === "base" ? "This Comp · All Lineups" : "This Comp · Selected Augment"}
          {confidence && <> · {confidence} sample confidence</>}
          {evidence.hint && <> · <strong>{evidence.hint}</strong></>}</span>
      </p>

      <CompPanels key={lens} inGuide initialLevel={initialLevel} initialItem={initialItem} initialHolder={initialHolder} initialPlan={initialPlan} onCode={onCode}
                  initialPane={initialPane} augmentMeta={augmentMeta} sliceId={sliceId} boardCode={lens === "base" ? comp.lineup_code : null}
                  comp={planComp} stats={stats} onOpenComp={onOpenComp}
                  view={view} championMeta={championMeta} traitMeta={traitMeta} itemMeta={itemMeta} />

      <details className="guide-evidence"><summary>More Ranked Details</summary>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6 mt-6">
        <div className="space-y-6">
          {/* Full synergy list */}
          {view.traits?.length > 0 && (
            <Section title="Most Common Trait Counts"
                     note="Each percentage shows how often this exact count appeared across the selected boards. The counts can come from different lineups.">
              <div className="flex flex-wrap gap-1.5">
                {view.traits.map((t) => (
                  <TraitBadge key={t.name} name={t.display || short(t.name)} units={t.units}
                              meta={traitMeta[t.name] || traitMeta[t.display || short(t.name)]}
                              pct={modalTrait(t, view.boards)?.pct} />
                ))}
              </div>
            </Section>
          )}

        </div>

        <div className="space-y-6">
          {/* Recommended augments, by the rarity they're offered at */}
          {RARITY_ORDER.some((r) => augmentsByRarity[r].length > 0) && (
            <Section title="Augments for This Comp"
                     note="Ranked by how much the comp's average placement improves when held with each. Hover for the effect text.">
              <div className="space-y-3">
                {RARITY_ORDER.map((rarity) => {
                  const rows = augmentsByRarity[rarity];
                  if (!rows.length) return null;
                  return (
                    <div key={rarity}>
                      <p className="text-[10px] tracking-wider mb-1.5"
                         style={{ color: RARITY[rarity] }}>{rarity}</p>
                      <div className="space-y-1">
                        {rows.map((a) => (
                          <EntryHover kind="augments" key={a.id} id={a.id} name={a.name} meta={a} as="div"
                            className="flex items-center gap-2 rounded-lg border px-2 py-1.5 cursor-default"
                            detail={<>
                              <span className="pair-effect">{a.description}</span>
                              <span className="pair-note">{a.avg.toFixed(2)} Avg. Place · {a.n.toLocaleString()} Boards With This Comp</span>
                            </>}>
                            <span className="shrink-0 rounded p-[2px]"
                                  style={{ border: `1.5px solid ${RARITY[rarity]}` }}>
                              <AugmentIcon plain src={a.icon} name={a.name} size={22} />
                            </span>
                            <span className="text-[12px] truncate flex-1 min-w-0">{a.name}</span>
                            <span className="mono text-[12px] shrink-0 font-bold" style={{ color: "var(--signal)" }}>
                              {a.lift.toFixed(2)}
                            </span>
                          </EntryHover>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}

          {/* Item builds */}
          <Section title="Recorded Item Sets" note="Results show average placement and the number of copies with that exact combination.">
            {view.units.filter((u) => u.builds?.length).slice(0, 3).map((u) => (
              <div key={u.id} className="mb-3.5">
                <p className="flex items-center gap-2 text-[13px] mb-2">
                  <ChampionButton unitId={u.id} name={short(u.name || u.id)}>
                    <ChampionIcon src={u.icon} name={short(u.name || u.id)} size={24} />
                  </ChampionButton>
                  {short(u.name || u.id)}
                </p>
                <div className="space-y-1.5">
                  {u.builds.map((b, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 border"
                         style={{ borderColor: "var(--line)", background: i === 0 ? "color-mix(in srgb, var(--signal) 6%, transparent)" : "transparent" }}>
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        {(b.items).map((id, j) => (
                          <ItemButton key={j} itemId={id} src={b.icons?.[j]} name={short(b.names?.[j] || id)}
                                      size={28} meta={itemMeta[id]} />
                        ))}
                      </div>
                      <span className="mono text-[13px] shrink-0" style={{ color: placementColor(b.avg, baseline) }}>
                        {b.avg}
                        <span className="text-[10px] ml-1" style={{ color: "var(--muted)" }}>n={b.n}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!view.units.some((u) => u.builds?.length) && (
              <p className="text-[12.5px]" style={{ color: "var(--dim)" }}>
                Not enough games with a repeated item set to report one.
              </p>
            )}
          </Section>

          {/* Item count on carry */}
          {view.item_count_curve?.length > 1 && (
            <Section title="Placement by Carry Item Count">
              <div className="flex gap-2.5">
                {view.item_count_curve.map((r) => (
                  <div key={r.items} className="flex-1 rounded-lg border px-2.5 py-2 text-center"
                       style={{ borderColor: "var(--line)" }}>
                    <p className="mono text-[16px]" style={{ color: placementColor(r.avg, baseline) }}>{r.avg}</p>
                    <p className="mono text-[10.5px]" style={{ color: "var(--dim)" }}>{r.items} item{r.items === 1 ? "" : "s"}</p>
                  </div>
                ))}
              </div>
            </Section>
          )}

        </div>
      </div>

      </details>
    </div>
  );
}
