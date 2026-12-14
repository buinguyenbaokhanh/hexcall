import { useListingState } from "./browse.jsx";
import { pageLink, usePageQuery } from "./Navigation.jsx";
import React, { useMemo } from "react";
import { normalize } from "./compRanking.js";
import { ChampionIcon } from "./icons.jsx";
import { EntryHover, Pairings } from "./Pairings.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { assignTiers } from "./tiers.jsx";
import { useReportFocus } from "./focus.jsx";
import { SegmentedToggle, RankingToolbar, StatTable, rankingColumns, pct } from "./table.jsx";

/**
 * Breakpoints are disjoint -- the pipeline records a board once, at the tier it
 * actually reached -- so the overall number for a trait is the sample-weighted
 * mean across them, not an unweighted average of the tier numbers. A trait with
 * a strong 6-piece played 40 times and a mediocre 2-piece played 4,000 times is
 * a mediocre trait overall, and averaging the tiers evenly would hide that.
 */
function overallOf(breakpoints) {
  const n = breakpoints.reduce((s, b) => s + b.n, 0) || 1;
  return {
    n,
    avg_placement: breakpoints.reduce((s, b) => s + b.avg_placement * b.n, 0) / n,
    win_rate: breakpoints.reduce((s, b) => s + (b.win_rate || 0) * b.n, 0) / n,
    top4_rate: breakpoints.reduce((s, b) => s + (b.top4_rate || 0) * b.n, 0) / n,
    play_rate: breakpoints.reduce((s, b) => s + (b.play_rate || 0), 0),
  };
}

/**
 * Trait tier list.
 *
 * Two readings, because the trait and the breakpoint are different decisions.
 * "Overall" answers whether the trait is worth playing at all; "by level"
 * splits each breakpoint into its own row, because 4 of a trait and 6 of it
 * cost different amounts and pay differently, and a single average across both
 * hides which one you should actually be building toward.
 */
export default function Traits({ stats, traitMeta, championMeta }) {
  const [view, setView] = useListingState("view", "overall");
  const [sort, setSort] = useListingState("sort", { key: "place", dir: "asc" });
  const [expanded, setExpanded] = useListingState("expanded", () => new Set());
  const [query, setQuery] = usePageQuery("traits");

  // Champions grouped by trait, from the champion catalogue rather than the
  // stats, so a trait shows its full roster even for units the crawl missed.
  const championsByTrait = useMemo(() => {
    const out = {};
    for (const [id, meta] of Object.entries(championMeta || {})) {
      for (const t of meta.traits || []) {
        (out[t] ||= []).push({ id, ...meta });
      }
    }
    for (const list of Object.values(out)) list.sort((a, b) => (a.cost ?? 9) - (b.cost ?? 9));
    return out;
  }, [championMeta]);

  const traits = useMemo(() => {
    return Object.entries(stats.traits || {}).filter(([, points]) => points.length).map(([id, breakpoints]) => {
      const meta = traitMeta?.[id] || {};
      const name = meta.name || stats.trait_names?.[id] || id;
      const champions = championsByTrait[name] || championsByTrait[id] || [];
      // The match feed identifies a unit-specific trait by its champion ID.
      // Use that exact match only when the roster has no trait membership.
      const owner = id.endsWith("_UniqueTrait") ? id.slice(0, -"_UniqueTrait".length) : null;
      const unique = owner && stats.champion_names?.[owner] && {
        id: owner, name: stats.champion_names[owner], icon: stats.champion_icons?.[owner],
        ...championMeta?.[owner],
      };
      const sorted = [...breakpoints].sort((a, b) => a.units - b.units);
      const best = sorted.reduce((a, b) => (b.avg_placement < a.avg_placement ? b : a));
      return {
        id, traitId: id, name,
        meta: { ...meta, icon: meta.icon || stats.trait_icons?.[id] },
        breakpoints: sorted,
        best,
        // Keyed by apiName, and the trend series collapses breakpoints, so the
        // same delta applies to every row the trait produces in either view.
        change: stats.place_change?.traits?.[id],
        ...overallOf(sorted),
        champions: champions.length || !unique ? champions : [unique],
      };
    });
  }, [stats, traitMeta, championsByTrait, championMeta]);

  // Tiers are assigned within the view being shown: ranking a 6-piece against
  // other 6-pieces is a different comparison from ranking whole traits, and
  // carrying one view's tiers into the other would mislabel both.
  const rows = useMemo(() => {
    if (view === "overall") return assignTiers(traits, "avg_placement");
    const flat = traits.flatMap((t) =>
      t.breakpoints.map((b) => ({ ...t, ...b, id: `${t.id}@${b.units}`, units: b.units })));
    return assignTiers(flat, "avg_placement");
  }, [traits, view]);

  const filtered = useMemo(() => {
    if (!query.trim()) return rows;
    const q = normalize(query);
    return rows.filter((r) => normalize(r.name).includes(q));
  }, [rows, query]);

  // Tell the assistant what's open, so a question can say "it" and resolve.
  const reportFocus = useReportFocus();
  const toggle = (id) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
    reportFocus("trait", next.has(id) ? rows.find((r) => r.id === id)?.name : null);
  };

  const baseline = stats.baseline_placement;

  const columns = useMemo(() => {
    const cols = [
      {
        key: "trait", label: "Trait", sortFn: (a, b) => a.name.localeCompare(b.name),
        cell: (t) => (
          <EntryHover kind="traits" id={t.traitId} meta={t.meta} name={t.name} className="db-identity" as="div" tabIndex={0} tap={false}>
            {!t.meta.icon && t.champions.length === 1 ? (
              <ChampionIcon src={t.champions[0].icon} name={t.champions[0].name} size={34} />
            ) : (
              <span className="db-trait">
                <TraitBadge plain name={t.name} units={t.units ?? t.best.units}
                            meta={t.meta} showName={false} size={32} />
              </span>
            )}
            <div className="min-w-0">
              <span className="db-name">{t.name}</span>
              {view === "level" ? <small>{t.units} {t.units === 1 ? "unit" : "units"}</small>
                : t.champions.length === 1 && <small>{t.champions[0].name}</small>}
            </div>
          </EntryHover>
        ),
      },
      ...rankingColumns(rows, baseline),
    ];

    if (view === "overall") {
      cols.push({
        key: "levels", label: "Levels", align: "right", width: 190,
        cell: (t) => (
          <span className="db-levels">
            {t.breakpoints.map((b) => {
              const isBest = b.units === t.best.units && t.breakpoints.length > 1;
              return (
                <span key={b.units}
                      title={`${b.units} Pieces · ${b.avg_placement.toFixed(2)} Avg. Place`}
                      data-best={isBest || undefined}>
                  {b.units}
                </span>
              );
            })}
          </span>
        ),
      });
    }

    return cols;
  }, [baseline, view, rows]);

  if (traits.length === 0) {
    return (
      <p className="text-[12.5px] py-10 text-center" style={{ color: "var(--dim)" }}>
        Trait rankings are unavailable for this sample.
      </p>
    );
  }

  return (
    <div className="database-page">
      <RankingToolbar query={query} setQuery={setQuery} placeholder="Search Traits">
        <SegmentedToggle value={view} onChange={setView}
                         options={[["overall", "Overall"], ["level", "By Level"]]} />
      </RankingToolbar>

      <StatTable
        summary={<>{filtered.length === rows.length ? rows.length : filtered.length + " of " + rows.length}
          {view === "overall" ? " Traits" : " Trait Levels"}
          <span className="db-hint">{view === "overall" ? "Highlighted levels have the best average placement."
            : "Each row shows a single trait level."}</span></>}
        columns={columns} rows={filtered} rowKey={(t) => t.id}
        sort={sort} onSortChange={setSort}
        expanded={expanded} onToggleRow={toggle}
        emptyMessage="Nothing matches this search."
        renderDetail={(t) => {
          const peak = Math.max(...t.breakpoints.map((b) => b.play_rate || 0), 0.0001);
          return (
            <div className="space-y-3.5 pt-2 max-w-2xl">
              <Pairings kind="traits" id={t.traitId} />
              {t.meta?.description && (
                <p className="text-[11.5px] leading-relaxed whitespace-pre-line"
                   style={{ color: "var(--text)", opacity: 0.8 }}>
                  {t.meta.description}
                </p>
              )}

              <div>
                <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                  Performance by Breakpoint
                </p>
                <div className="space-y-1">
                  {t.breakpoints.map((b) => {
                    const isBest = b.units === t.best.units;
                    return (
                      <div key={b.units}
                           className="relative flex items-center gap-2.5 rounded-md px-2 py-1.5 overflow-hidden"
                           style={{ background: isBest ? "color-mix(in srgb, var(--signal) 8%, transparent)" : "transparent" }}>
                        <span className="absolute inset-y-0 left-0 rounded-md"
                              style={{ width: `${((b.play_rate || 0) / peak) * 100}%`,
                                       background: "linear-gradient(90deg, var(--faint), transparent)" }} />
                        <span className="relative shrink-0 text-[12px] font-semibold">
                          {b.units} {b.units === 1 ? "unit" : "units"}
                        </span>
                        <span className="relative mono text-[11px] flex-1" style={{ color: "var(--dim)" }}>
                          {b.n.toLocaleString()} Boards ({pct(b.play_rate)})
                        </span>
                        <span className="relative mono text-[11px] shrink-0" style={{ color: "var(--dim)" }}>
                          {pct(b.top4_rate)} Top 4
                        </span>
                        <span className="relative mono text-[13px] font-bold w-11 text-right shrink-0"
                              style={{ color: b.avg_placement < baseline ? "var(--signal)" : "var(--text)" }}>
                          {b.avg_placement.toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {t.champions.length > 0 && (
                <div>
                  <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                    Champions with This Trait
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {t.champions.map((c) => (
                      <a key={c.id} href={pageLink("champions", c.name)} className="row-hover flex items-center gap-1.5 rounded-lg border px-2 py-1"
                            style={{ borderColor: "var(--line)" }}>
                        <ChampionIcon unitId={c.id} src={c.icon} name={c.name} size={22} />
                        <span className="text-[11.5px]">{c.name}</span>
                        {c.cost && (
                          <span className="mono text-[10px]" style={{ color: "var(--dim)" }}>{c.cost}g</span>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        }} />
    </div>
  );
}
