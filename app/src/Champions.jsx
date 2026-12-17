import { useListingState } from "./browse.jsx";
import { pageLink, usePageQuery } from "./Navigation.jsx";
import React, { useMemo } from "react";
import { LockKeyhole } from "lucide-react";
import { normalize, searchTerm } from "./compRanking.js";
import { ChampionIcon, ItemButton, ItemHover, ItemIcon } from "./icons.jsx";
import { ChampionButton, ChampionUnlock } from "./ChampionPeek.jsx";
import { unlockFor } from "./unlocks.js";
import { assignTiers } from "./tiers.jsx";
import { useReportFocus } from "./focus.jsx";
import { StatGrid } from "./stats.jsx";
import { TraitChip } from "./TraitBadge.jsx";
import {
  FilterChips, RankingToolbar, StatTable, rankingColumns, pct, COST_COLORS,
} from "./table.jsx";

const costColor = (cost) => COST_COLORS[cost] || "var(--accent)";
const ROLE_COLORS = {
  Carry: "#FF926F", Fighter: "#FFCA3A", Tank: "#E6AB82", Marksman: "#FF926F",
  Caster: "#C793FD", Reaper: "#F472B6", Specialist: "#38BDF8", Assassin: "#F472B6",
};

function CostBadge({ cost }) {
  if (!cost) return null;
  const color = costColor(cost);
  return (
    <span className="mono text-[10.5px] font-bold px-1.5 py-[1px] rounded shrink-0"
          style={{ color, background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
      {cost}g
    </span>
  );
}

function BuildRow({ build, itemMeta, baseline, best }) {
  const good = build.avg_placement < baseline;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 border"
         style={{ borderColor: best ? "color-mix(in srgb, var(--signal) 40%, transparent)" : "var(--line)",
                  background: best ? "color-mix(in srgb, var(--signal) 6%, transparent)" : "transparent" }}>
      <span className="flex items-center gap-1.5 min-w-0 flex-wrap">
        {build.items.map((id, i) => (
          <ItemButton key={i} itemId={id} src={build.icons?.[i]} name={build.names?.[i] || id}
                      size={30} meta={itemMeta[id]} />
        ))}
      </span>
      <span className="mono text-[12.5px] shrink-0" style={{ color: good ? "var(--signal)" : "var(--text)" }}>
        {build.avg_placement.toFixed(2)}
        <span className="text-[10px] ml-1" style={{ color: "var(--muted)" }}>{build.n.toLocaleString()} Boards</span>
      </span>
    </div>
  );
}

/**
 * The components you need to hold to build the recommended set.
 *
 * This is the closest honest answer to "what should I take on carousel":
 * tft-match-v1 returns one end-of-game snapshot with no round timeline, so
 * *when* a component was picked up genuinely cannot be measured from it. What
 * can be measured is which components the best-performing build consumes, and
 * how often each is needed -- which is the information a carousel decision
 * actually turns on.
 */
function ComponentPriority({ build, itemMeta }) {
  const counts = new Map();
  for (const id of build.items) {
    for (const c of itemMeta[id]?.recipe || []) {
      const prev = counts.get(c.id) || { ...c, n: 0 };
      counts.set(c.id, { ...prev, n: prev.n + 1 });
    }
  }
  const components = [...counts.values()].sort((a, b) => b.n - a.n);
  if (components.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {components.map((c) => (
        <ItemHover as="button" type="button" key={c.id} itemId={c.id} name={c.name} src={c.icon}
                   meta={itemMeta[c.id]} aria-label={c.name + (c.n > 1 ? " ×" + c.n : "")}
                   className="item-hover flex min-h-9 items-center gap-1.5 rounded border px-2 py-1 hover:bg-white/5"
                   style={{ borderColor: "var(--line)" }}>
          <ItemIcon plain src={c.icon} name={c.name} size={24} />
          <span className="text-[11px]" style={{ color: "var(--dim)" }}>{c.name}</span>
          {c.n > 1 && (
            <span className="mono text-[10.5px] font-bold" style={{ color: "var(--accent)" }}>×{c.n}</span>
          )}
        </ItemHover>
      ))}
    </div>
  );
}

/**
 * The individual items most often seen on a unit, regardless of what they were
 * paired with.
 *
 * The pipeline measures item *sets* -- the full three-slot build -- which is
 * the right unit for "what should I build", but the wrong one for a glance
 * down a tier list: a unit with its damage spread over four viable third items
 * looks itemless when only whole sets are counted. Summing each item's
 * appearances across every measured set recovers "this unit wants Blue Buff"
 * without losing the set detail, which is still there on expand.
 */
function popularItems(builds, limit = 5) {
  const counts = new Map();
  for (const b of builds) {
    b.items.forEach((id, i) => {
      const prev = counts.get(id) || { id, name: b.names?.[i] || id, icon: b.icons?.[i], n: 0 };
      counts.set(id, { ...prev, n: prev.n + b.n });
    });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}

/**
 * Unit tier list.
 *
 * Rows come from the published champion catalogue (the live set's playable
 * roster) plus measured units. Either source can be incomplete at set launch.
 */
export default function Champions({ stats, championMeta, itemMeta = {}, traitMeta = {} }) {
  const [roleFilter, setRoleFilter] = useListingState("roleFilter", "all");
  const [costFilter, setCostFilter] = useListingState("costFilter", "all");
  const [sort, setSort] = useListingState("sort", { key: "place", dir: "asc" });
  const [expanded, setExpanded] = useListingState("expanded", () => new Set());
  const [query, setQuery] = usePageQuery("champions", () => { setCostFilter("all"); setRoleFilter("all"); });

  const { rows, measuredCount } = useMemo(() => {
    const catalog = championMeta || {};
    const ids = new Set([...Object.keys(catalog), ...Object.keys(stats.champions || {})]);

    const measured = [];
    const unmeasured = [];
    for (const id of ids) {
      const meta = catalog[id] || {};
      const s = stats.champions?.[id];
      const builds = (stats.unit_items?.[id] || []).map((b) => ({
        ...b,
        names: b.items.map((item, i) => b.names?.[i] || itemMeta[item]?.name || stats.item_names?.[item] || item),
        icons: b.items.map((item, i) => b.icons?.[i] || itemMeta[item]?.icon || stats.item_icons?.[item]),
      }));
      const name = meta.name || stats.champion_names?.[id] || id;
      const classes = meta.classes || [];
      // Classes are also traits. Show each once and keep both searchable.
      const traits = (meta.traits || []).filter((t) => !classes.includes(t));
      const row = {
        id,
        name,
        icon: meta.icon || stats.champion_icons?.[id],
        cost: meta.cost,
        role: meta.role || meta.role_group,
        roleGroup: meta.role_group,
        unlock: unlockFor(id),
        traits,
        classes,
        search: normalize([name, meta.role, meta.role_group, ...traits, ...classes].join(" ")),
        baseStats: !meta.stats_patch || meta.stats_patch === (stats.patch_label || stats.patch) ? meta.stats : null,
        ability: meta.ability,
        builds,
        topItems: popularItems(builds),
        comps: stats.champion_comps?.[id] || [],
        change: stats.place_change?.units?.[id],
        ...(s || {}),
        measured: Boolean(s),
      };
      (s ? measured : unmeasured).push(row);
    }
    return { rows: [...assignTiers(measured, "avg_placement"), ...unmeasured],
             measuredCount: measured.length };
  }, [stats, championMeta, itemMeta]);

  const filtered = useMemo(() => {
    let out = rows;
    if (roleFilter !== "all") out = out.filter((r) => r.roleGroup === roleFilter);
    if (costFilter !== "all") out = out.filter((r) => r.cost === costFilter);
    if (query.trim()) {
      const terms = searchTerm(query).split(/\s+/);
      out = out.filter((r) => terms.every((term) => r.search.includes(term)));
    }
    return out;
  }, [rows, roleFilter, costFilter, query]);

  // Tell the assistant what's open, so a question can say "it" and resolve.
  const reportFocus = useReportFocus();
  const toggle = (id) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
    reportFocus("unit", next.has(id) ? rows.find((r) => r.id === id)?.name : null);
  };
  const leaders = useMemo(() => {
    const byCost = new Map();
    for (const row of rows) {
      if (row.measured && row.cost && (!byCost.has(row.cost) || row.n > byCost.get(row.cost).n)) {
        byCost.set(row.cost, row);
      }
    }
    return [...byCost.values()].sort((a, b) => a.cost - b.cost);
  }, [rows]);
  const costs = [...new Set(rows.map((r) => r.cost).filter(Boolean))].sort((a, b) => a - b);
  const roles = [...new Set(rows.map((r) => r.roleGroup).filter(Boolean))].sort();

  const baseline = stats.baseline_placement;

  const hasDetails = rows.some((r) => r.traits.length || r.classes.length || r.role);
  const columns = useMemo(() => [
    {
      key: "unit", label: "Champion", sortFn: (a, b) => a.name.localeCompare(b.name),
      cell: (c) => (
        <div className="db-identity db-champion">
          <ChampionButton unitId={c.id} name={c.name} className="unit-portrait shrink-0"
                          style={{ border: `1.5px solid ${c.cost ? costColor(c.cost) : "var(--line)"}` }}>
            <ChampionIcon src={c.icon} name={c.name} size={36} />
            {c.unlock && <LockKeyhole className="db-lock" aria-hidden strokeWidth={2.5} />}
          </ChampionButton>
          <div className="db-name-line">
            <span className="db-name">{c.name}</span>
            <CostBadge cost={c.cost} />
            {c.role && (
              <span className="db-role" style={{ "--role-color": ROLE_COLORS[c.roleGroup] || "var(--dim)" }}>
                {c.role}
              </span>
            )}
          </div>
          {(c.traits.length > 0 || c.classes.length > 0) && (
            <div className="db-unit-traits">
              {c.traits.map((t) => <TraitChip key={t} name={t} meta={traitMeta[t]} />)}
              {c.classes.length > 0 && (
                <span className="db-unit-classes">
                  <span>{c.classes.length === 1 ? "Class" : "Classes"}</span>
                  {c.classes.map((t) => <TraitChip key={t} name={t} meta={traitMeta[t]} />)}
                </span>
              )}
            </div>
          )}
        </div>
      ),
    },
    ...rankingColumns(rows, baseline),
    {
      key: "items", label: "Popular Items", align: "right", width: 198,
      cell: (c) => (
        <span className="db-popular max-[430px]:mx-auto max-[430px]:max-w-[120px]">
          {c.topItems.length === 0 && "—"}
          {c.topItems.map((it) => (
            <ItemButton key={it.id} itemId={it.id} src={it.icon} name={it.name} size={28} meta={itemMeta[it.id]} />
          ))}
        </span>
      ),
    },
  ].filter((c) => c.key !== "items" || rows.some((r) => r.topItems.length)), [baseline, itemMeta, traitMeta, rows]);

  if (rows.length === 0) {
    return (
      <p className="text-[12.5px] py-10 text-center" style={{ color: "var(--dim)" }}>
        Champion rankings are unavailable for this sample.
      </p>
    );
  }

  return (
    <div className="database-page champions-page">
      {leaders.length > 0 && (
        <section className="cost-leaders" aria-labelledby="cost-leaders-title">
          <div className="section-heading"><h2 id="cost-leaders-title" className="section-title">Most Played by Cost</h2></div>
          <div className="leader-list scroll-thin">
            {leaders.map((c) => (
              <button key={c.id} style={{ "--cost-color": costColor(c.cost) }}
                      aria-label={`View ${c.name}, Most Played ${c.cost}-Cost Unit`}
                      onClick={() => {
                        setCostFilter("all"); setRoleFilter("all"); setQuery(c.name);
                        setExpanded(new Set([c.id])); reportFocus("unit", c.name);
                      }}>
                <ChampionIcon unitId={c.id} className="portrait" src={c.icon} name={c.name} size={39} />
                <span className="min-w-0">
                  <small>{c.cost} Gold</small><strong>{c.name}</strong>
                  <span className="share">{pct(c.n / stats.sample_size)} of Boards</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <RankingToolbar query={query} setQuery={setQuery}
                      label={hasDetails ? "Search Champions by Name, Trait, Class or Role" : "Search Champions"}
                      placeholder={hasDetails ? "Name, Trait, Class or Role" : "Search Champions"}>
        {costs.length > 1 && <FilterChips label="Cost" value={costFilter} onChange={setCostFilter}
          options={[["all", "All"], ...costs.map((c) => [c, `${c}g`, costColor(c)])]} />}
        {roles.length > 1 && <select aria-label="Filter by Role" className="roster-role"
                                    value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="all">All Roles</option>
          {roles.map((role) => <option key={role}>{role}</option>)}
        </select>}
        {(query || costFilter !== "all" || roleFilter !== "all") && (
          <button className="reset-filters" onClick={() => {
            setQuery(""); setCostFilter("all"); setRoleFilter("all"); setExpanded(new Set()); reportFocus("unit", null);
          }}>Reset</button>
        )}
      </RankingToolbar>

      <StatTable
        summary={<>{filtered.length !== rows.length ? `${filtered.length} of ${rows.length} Champions`
          : measuredCount < rows.length ? `${measuredCount} Ranked · ${rows.length} in Roster`
          : `${rows.length} Champions`}
          <span className="db-portrait-hint">Hover or tap for unlocks, stats and item recipes.</span></>}
        columns={columns} rows={filtered} rowKey={(c) => c.id}
        sort={sort} onSortChange={setSort}
        expanded={expanded} onToggleRow={toggle}
        pinLast={(c) => !c.measured}
        renderDetail={(c) => (
          <div className="space-y-3.5 pt-2">
            <ChampionUnlock rule={c.unlock} />
            {c.builds.length > 0 ? (
              <>
                <div>
                  <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                    Item Builds <span className="tracking-normal">· by Average Placement</span>
                  </p>
                  <div className="space-y-1.5 max-w-2xl">
                    {c.builds.slice(0, 5).map((b, i) => (
                      <BuildRow key={i} build={b} itemMeta={itemMeta}
                                baseline={baseline} best={i === 0} />
                    ))}
                  </div>
                </div>

                {c.builds[0].items.some((id) => itemMeta[id]?.recipe?.length) && <div>
                  <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                    Components for the Top Build
                  </p>
                  <ComponentPriority build={c.builds[0]} itemMeta={itemMeta} />
                </div>}
              </>
            ) : (
              <p className="text-[11.5px]" style={{ color: "var(--muted)" }}>
                No item build appeared often enough to rank.
              </p>
            )}

            {c.baseStats && Object.keys(c.baseStats).length > 0 && (
              <div>
                <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                  Base Stats <span className="tracking-normal">(1★)</span>
                </p>
                <div className="max-w-2xl"><StatGrid stats={c.baseStats} /></div>
              </div>
            )}

            {/* Which comps this unit actually gets played in */}
            {c.comps?.length > 0 && (
              <div>
                <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                  Played In
                </p>
                <div className="space-y-1 max-w-2xl">
                  {c.comps.map((cp) => (
                    <div key={cp.comp} className="flex items-center gap-2.5 rounded border px-2.5 py-1.5"
                         style={{ borderColor: "var(--line)" }}>
                      <span className="text-[12px] flex-1 min-w-0">
                        {stats.comps?.[cp.comp] ? (
                          <a className="underline text-left" href={pageLink("comps", stats.comp_names?.[cp.comp] || cp.comp)}>
                            {stats.comp_names?.[cp.comp] || cp.comp}
                          </a>
                        ) : stats.comp_names?.[cp.comp] || cp.comp}
                      </span>
                      <span className="mono text-[10.5px] shrink-0" style={{ color: "var(--dim)" }}>
                        {(cp.share * 100).toFixed(0)}% of Boards
                      </span>
                      <span className="mono text-[12.5px] shrink-0 w-10 text-right"
                            style={{ color: cp.avg_placement < baseline ? "var(--signal)" : "var(--text)" }}>
                        {cp.avg_placement.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {c.ability && (
              <div>
                <p className="text-[10px] tracking-wider mb-1.5" style={{ color: "var(--muted)" }}>
                  Ability
                </p>
                <div className="flex items-start gap-2.5 max-w-2xl">
                  {c.ability.icon && (
                    <img src={c.ability.icon} alt="" loading="lazy"
                         className="w-8 h-8 rounded border shrink-0"
                         style={{ borderColor: "var(--line)" }}
                         onError={(e) => { e.currentTarget.style.display = "none"; }} />
                  )}
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium mb-0.5">{c.ability.name}</p>
                    <p className="text-[11.5px] leading-relaxed whitespace-pre-line"
                       style={{ color: "var(--dim)" }}>
                      {c.ability.description}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )} />
    </div>
  );
}
