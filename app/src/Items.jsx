import { useListingState } from "./browse.jsx";
import { pageLink, usePageQuery } from "./Navigation.jsx";
import React, { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import { itemReach } from "./itemFlex.js";
import { isRecipe } from "./inventory.js";
import { matchesSearch } from "./compRanking.js";
import { Pairings } from "./Pairings.jsx";
import { ChampionIcon, ItemHover, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { assignTiers } from "./tiers.jsx";
import { useReportFocus } from "./focus.jsx";
import { StatChip } from "./stats.jsx";
import { FilterChips, RankingToolbar, StatTable, rankingColumns, pct } from "./table.jsx";

/**
 * Item categories, derived from the crafting recipe rather than a hand-kept
 * list: an item with no recipe is a basic component, one built from two
 * components is a completed item. Name-based checks only cover the classes
 * Riot distinguishes by name (emblems, radiant/artifact variants), which the
 * recipe alone can't separate from ordinary completed items.
 */
function categoryOf(id, meta) {
  const name = `${id} ${meta?.name || ""}`;
  if (/Emblem/i.test(name)) return "Emblem";
  if (/Radiant/i.test(name)) return "Radiant";
  if (/Artifact|Ornn/i.test(name)) return "Artifact";
  // Set-specific item lines (Set 17's Anima Squad tier-2s, and the same shape
  // in earlier sets) are their own class: they aren't crafted from components
  // and would otherwise be miscounted as basic components.
  if (/Item_Tier\d|SquadItem|Support|Trainer/i.test(id)) return "Special";
  if (meta?.recipe?.length) return "Completed";
  // A real component is an ingredient in something. Anything with no recipe
  // that nothing is built from is a one-off (Empty Bag, consumables) rather
  // than a component you hold and combine.
  return meta?.isComponent ? "Component" : "Special";
}

const CATEGORIES = ["Completed", "Component", "Radiant", "Artifact", "Emblem", "Special"];

function ItemDetailCard({ it, itemMeta, stats }) {
  const meta = itemMeta[it.id] || {};
  const coverage = useMemo(() => isRecipe(it.id, meta) && itemReach(Object.values(stats.comps || {}), it.id),
    [it.id, meta, stats]);
  return (
    <div className="rounded-lg border p-3 max-w-2xl" style={{ borderColor: "var(--line)" }}>
      <div className="flex items-center flex-wrap gap-2 mb-1.5">
        <ItemIcon src={it.icon} name={it.name} size={26} />
        <span className="display text-[13px]" style={{ color: "var(--text)" }}>{it.name}</span>
        {isRecipe(it.id, meta) && <a className="plan-items-link" href={"#/advisor?" + new URLSearchParams({ item: it.id })}
          title={"Open " + it.name + " in Build Advisor"}>
          Plan This Item <ArrowUpRight size={14} aria-hidden />
        </a>}
      </div>
      {coverage && <p className="text-xs mb-2" style={{ color: "var(--dim)" }}>
        <b style={{ color: "var(--accent)" }}>Item Flexibility</b> · {coverage.lineups
          ? <>{coverage.lineups} {coverage.lineups === 1 ? "Comp" : "Comps"} · {coverage.holders} {coverage.holders === 1 ? "Holder" : "Holders"} in featured lineups</>
          : <>Comp pairings unavailable{it.holders.length > 0 && <> · {it.holders.length} {it.holders.length === 1 ? "Holder" : "Holders"} across sampled boards</>}</>}
      </p>}
      {meta.stats?.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 mb-2 pb-2 border-b" style={{ borderColor: "var(--line)" }}>
          {meta.stats.map((s) => (
            <StatChip key={s.key || s.label} statKey={s.key} label={s.label} value={s.value} />
          ))}
        </div>
      )}
      {meta.description && (
        <p className="text-[11.5px] leading-relaxed whitespace-pre-line mb-2"
           style={{ color: "var(--text)", opacity: 0.85 }}>
          {meta.description}
        </p>
      )}
      {meta.recipe?.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] tracking-wider mr-0.5" style={{ color: "var(--muted)" }}>Combine</span>
          {meta.recipe.map((c, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span style={{ color: "var(--muted)" }}>+</span>}
              <span className="inline-flex items-center gap-1.5 text-[12px]">
                <ItemIcon src={c.icon} name={c.name} size={22} />{c.name}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

function HolderList({ it, stats }) {
  const [expanded, setExpanded] = React.useState(false);
  const limit = 5;
  const visible = expanded ? it.holders : it.holders.slice(0, limit);
  if (!visible.length) return (
    <p className="text-[11.5px]" style={{ color: "var(--muted)" }}>
      No single champion held this often enough to rank.
    </p>
  );
  return (
    <div className="max-w-2xl">
      <div className="flex justify-between gap-2 text-xs mb-1.5" style={{ color: "var(--dim)" }}>
        <strong>Most Common Holders</strong>
        <span>Avg. Place</span>
      </div>
      <div className="space-y-1">
        {visible.map((h) => {
          const name = stats.champion_names?.[h.champion] || h.champion;
          return (
            <a key={h.champion} href={pageLink("champions", name)}
               className="row-hover db-holder flex items-center gap-2.5 rounded border px-2.5 py-1.5"
               style={{ borderColor: "var(--line)" }}>
              <ChampionIcon unitId={h.champion} src={stats.champion_icons?.[h.champion]} name={name} size={27} />
              <span className="text-xs flex-1 min-w-0 break-words">{name}</span>
              <span className="mono text-[11px] text-right shrink-0" style={{ color: "var(--dim)" }}>
                {h.n.toLocaleString()} {h.n === 1 ? "Copy" : "Copies"}
                {/* Older snapshots only counted distinct boards. */}
                {it.copies > 0 && <span className="block">{pct(h.n / it.copies)} of Copies</span>}
              </span>
              <span className="mono text-[13px] font-bold shrink-0 w-11 text-right"
                    style={{ color: h.avg_placement < stats.baseline_placement ? "var(--signal)" : "var(--text)" }}>
                {h.avg_placement.toFixed(2)}
              </span>
            </a>
          );
        })}
      </div>
      {it.holders.length > limit && (
        <button type="button" className="text-xs min-h-10 w-full" style={{ color: "var(--accent)" }}
                aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show Fewer Holders" : `Show All ${it.holders.length} Holders`}
        </button>
      )}
      <p className="text-[11px] mt-1 leading-snug" style={{ color: "var(--muted)" }}>
        Across {it.n.toLocaleString()} sampled boards with {it.name}. Each equipped copy counts separately.
      </p>
    </div>
  );
}

/**
 * Item tier list with the "who should hold this" answer attached.
 *
 * The unit page answers "what should this champion hold"; this is the same
 * data read the other way round, which is the question you actually have when
 * a component drops and you're deciding what to build.
 */
export default function Items({ stats, itemMeta = {} }) {
  const [category, setCategory] = useListingState("category", "Completed");
  const [sort, setSort] = useListingState("sort", { key: "place", dir: "asc" });
  const [expanded, setExpanded] = useListingState("expanded", () => new Set());
  const [query, setQuery] = usePageQuery("items", () => { setCategory("all"); });

  // Which ids are actually ingredients in some recipe -- the only reliable way
  // to tell a real component from a no-recipe one-off.
  const componentIds = useMemo(() => {
    const s = new Set();
    for (const m of Object.values(itemMeta || {})) {
      for (const c of m.recipe || []) s.add(c.id);
    }
    return s;
  }, [itemMeta]);

  const rows = useMemo(() => {
    const raw = Object.entries(stats.items || {}).map(([id, s]) => {
      const meta = itemMeta[id];
      return {
        id,
        name: meta?.name || stats.item_names?.[id] || id,
        icon: meta?.icon || stats.item_icons?.[id],
        category: categoryOf(id, meta && { ...meta, isComponent: componentIds.has(id) }),
        holders: [...(stats.item_holders?.[id] || [])].sort((a, b) => b.n - a.n || a.avg_placement - b.avg_placement),
        change: stats.place_change?.items?.[id],
        ...s,
      };
    });
    return assignTiers(raw, "avg_placement");
  }, [stats, itemMeta, componentIds]);

  const counts = useMemo(() => {
    const c = { all: rows.length };
    for (const cat of CATEGORIES) c[cat] = rows.filter((r) => r.category === cat).length;
    return c;
  }, [rows]);

  const categories = CATEGORIES.filter((c) => counts[c]);
  // Some sets publish match data before crafting recipes are available.
  const activeCategory = counts[category] ? category : "all";
  const filtered = useMemo(() => {
    let out = activeCategory === "all" ? rows : rows.filter((r) => r.category === activeCategory);
    if (query.trim()) {
      out = out.filter((r) => matchesSearch(r.name, query));
    }
    return out;
  }, [rows, activeCategory, query]);

  // Tell the assistant what's open, so a question can say "it" and resolve.
  const reportFocus = useReportFocus();
  const toggle = (id) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
    reportFocus("item", next.has(id) ? rows.find((r) => r.id === id)?.name : null);
  };

  const baseline = stats.baseline_placement;

  const columns = useMemo(() => [
    {
      key: "item", label: "Item", sortFn: (a, b) => a.name.localeCompare(b.name),
      cell: (it) => (
        <ItemHover itemId={it.id} meta={itemMeta[it.id]} name={it.name} src={it.icon} className="db-identity" as="div" tabIndex={0} tap={false}>
          <ItemIcon plain src={it.icon} name={it.name} size={36} meta={itemMeta[it.id]} />
          <div className="min-w-0">
            <span className="db-name">{it.name}</span>
            {activeCategory === "all" && itemMeta[it.id] && <small>{it.category}</small>}
          </div>
        </ItemHover>
      ),
    },
    ...rankingColumns(rows, baseline),
    {
      key: "holders", label: "Popular Units", align: "right", width: 190,
      cell: (it) => (
        <span className="db-popular">
          {it.holders.length === 0 && "—"}
          {it.holders.slice(0, 5).map(({ champion }) => {
            const name = stats.champion_names?.[champion] || champion;
            return (
              <ChampionButton key={champion} unitId={champion} name={name}>
                <ChampionIcon src={stats.champion_icons?.[champion]} name={name} size={27} className="!rounded-md" />
              </ChampionButton>
            );
          })}
        </span>
      ),
    },
  ].filter((c) => c.key !== "holders" || rows.some((r) => r.holders.length)), [baseline, itemMeta, stats, rows, activeCategory]);

  if (rows.length === 0) {
    return (
      <p className="text-[12.5px] py-10 text-center" style={{ color: "var(--dim)" }}>
        Item rankings are unavailable for this sample.
      </p>
    );
  }

  return (
    <div className="database-page">
      <RankingToolbar query={query} setQuery={setQuery} placeholder="Search Items">
        {categories.length > 1 && (
          <FilterChips value={activeCategory} onChange={setCategory} counts={counts}
            options={[["all", "All"], ...categories.map((c) => [c, c])]} />
        )}
      </RankingToolbar>

      <StatTable
        summary={`${filtered.length === rows.length ? rows.length : filtered.length + " of " + rows.length} Items`}
        columns={columns} rows={filtered} rowKey={(it) => it.id}
        sort={sort} onSortChange={setSort}
        expanded={expanded} onToggleRow={toggle}
        renderDetail={(it) => (
          <div className="space-y-3.5 pt-2">
            {(itemMeta[it.id]?.recipe?.length > 0 || itemMeta[it.id]?.stats?.length > 0 || itemMeta[it.id]?.description) && (
              <ItemDetailCard it={it} itemMeta={itemMeta} stats={stats} />
            )}

            <Pairings kind="items" id={it.id} />
            <HolderList it={it} stats={stats} />
          </div>
        )} />
    </div>
  );
}
