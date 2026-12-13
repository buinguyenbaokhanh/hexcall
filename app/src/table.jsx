import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp, ChevronsUpDown, Search } from "lucide-react";
import { TierBadge } from "./tiers.jsx";
import "./database.css";

// ---------------------------------------------------------------------------
// Formatting shared by every stats tab.

export function timeAgo(ts) {
  if (!ts) return "unknown";
  const s = Math.floor((Date.now() - ts * 1000) / 1000);
  if (s < 90) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

export const num = (v) => (v ?? 0).toLocaleString();
export const pct = (v, digits = 1) => `${((v || 0) * 100).toFixed(digits)}%`;

// TFT's own cost-tier colours -- players read grey/green/blue/purple/gold as
// 1/2/3/4/5 cost straight from the shop, so reusing that needs no legend.
export const COST_COLORS = {
  1: "#9FB0C4", 2: "#3FBF6F", 3: "#4FA3F7", 4: "#B571F0", 5: "#F0B429", 7: "#ff89b5",
};

// ---------------------------------------------------------------------------

export function RankingToolbar({ query, setQuery, placeholder, label = placeholder, children }) {
  return (
    <div className="roster-toolbar">
      <label className="roster-search">
        <Search size={16} aria-hidden="true" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
               aria-label={label} placeholder={placeholder} />
      </label>
      {children}
    </div>
  );
}

/** One row of pill filters. `options` is [value, label, color?] triples. */
export function FilterChips({ label, options, value, onChange, counts }) {
  const style = (active, color = "var(--text)") => ({
    borderColor: active ? color : "var(--line)",
    background: active ? `color-mix(in srgb, ${color} 16%, transparent)` : "transparent",
    color: active ? "var(--text)" : "var(--dim)",
  });
  return (
    <div className="filter-chips flex items-center gap-1.5 flex-wrap">
      {label && (
        <span className="text-[10px] uppercase tracking-wider mr-0.5" style={{ color: "var(--muted)" }}>
          {label}
        </span>
      )}
      {options.map(([val, text, color]) => (
        <button key={String(val)} aria-pressed={value === val} onClick={() => onChange(val)}
                className="text-[11.5px] font-medium px-2.5 py-1 rounded-full border transition-colors flex items-center gap-1.5"
                style={style(value === val, color)}>
          {color && <span className="w-2 h-2 rounded-full" style={{ background: color }} />}
          {text}
          {counts?.[val] != null && <span className="mono opacity-60">{counts[val]}</span>}
        </button>
      ))}
    </div>
  );
}

/** Segmented control for mutually exclusive views (Overall / by Level). */
export function SegmentedToggle({ options, value, onChange }) {
  return (
    <div className="inline-flex rounded-md border overflow-hidden shrink-0" style={{ borderColor: "var(--line)" }}>
      {options.map(([val, text]) => (
        <button key={val} aria-pressed={value === val} onClick={() => onChange(val)}
                className="text-[11.5px] px-3 py-1.5 transition-colors"
                style={{
                  background: value === val ? "var(--raised)" : "transparent",
                  color: value === val ? "var(--text)" : "var(--dim)",
                }}>
          {text}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

/**
 * Placement cell. Green when the row beats the field average, plain otherwise
 * -- the same convention the comp and advisor views already use, so a number
 * reads the same way wherever it appears.
 */
export function Place({ value, baseline, size = 15 }) {
  if (value == null) return <span style={{ color: "var(--muted)" }}>—</span>;
  return (
    <span className="mono font-bold" style={{
      fontSize: size,
      color: value < baseline ? "var(--signal)" : "var(--text)",
    }}>
      {value.toFixed(2)}
    </span>
  );
}

// Below this the arrow is noise dressed as a signal, so it renders flat.
const CHANGE_DEADBAND = 0.05;

/**
 * Movement since the previous window.
 *
 * Placement is inverted -- lower is better -- so a NEGATIVE delta is an
 * improvement and gets the good colour. The arrow follows the quality, not the
 * arithmetic sign, because "down 0.3 placement" and "got better" are the same
 * event and showing a red down-arrow for it would be read backwards every time.
 */
export function PlaceChange({ change }) {
  if (!change || change.delta == null) {
    return <span className="text-[11px]" style={{ color: "var(--muted)" }}>—</span>;
  }
  const d = change.delta;
  const flat = Math.abs(d) < CHANGE_DEADBAND;
  const color = flat ? "var(--dim)" : d < 0 ? "var(--signal)" : "var(--danger)";
  return (
    <span className="mono text-[12.5px] whitespace-nowrap" style={{ color }}
          title={`${change.prev?.toFixed(2)} → ${change.curr?.toFixed(2)}  `
               + `(${num(change.n_prev)} then ${num(change.n_curr)} boards)`}>
      {flat ? "±0.00" : `${d > 0 ? "+" : ""}${d.toFixed(2)}`}
    </span>
  );
}

/**
 * Sample cell: the absolute board count with its share of the slice beneath.
 * Both matter and neither substitutes for the other -- a 25% play rate on a
 * 4,000-board slice is a very different claim from the same rate on 500,000.
 */
export function Frequency({ n, rate }) {
  if (n == null) return <span style={{ color: "var(--muted)" }}>—</span>;
  return (
    <span className="db-frequency mono" title="Boards and play rate">
      {num(n)}
      {rate != null && (
        <span>{pct(rate)}</span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------

// Use the same column order on all three rankings. Catalogue-only rows have
// no measurements, and some samples have no previous period for comparison.
export function rankingColumns(rows, baseline) {
  if (!rows.some((r) => r.avg_placement != null)) return [];
  const percent = (field, label) => ({
    key: field, label, align: "right", width: 94, defaultDir: "desc",
    sortFn: (a, b) => (a[field] ?? 0) - (b[field] ?? 0),
    cell: (r) => r[field] == null ? "—" : pct(r[field]),
  });
  const columns = [
    {
      key: "tier", label: "Tier", align: "center", width: 68,
      sortFn: (a, b) => a.avg_placement - b.avg_placement,
      cell: (r) => <TierBadge tier={r.tier} />,
    },
    {
      key: "place", label: "Avg. place", align: "right", width: 108,
      sortFn: (a, b) => a.avg_placement - b.avg_placement,
      cell: (r) => r.measured === false
        ? <span className="section-meta">Unranked</span>
        : <Place value={r.avg_placement} baseline={baseline} />,
    },
  ];
  if (rows.some((r) => r.top4_rate != null)) columns.push(percent("top4_rate", "Top 4"));
  if (rows.some((r) => r.win_rate != null)) columns.push(percent("win_rate", "Win rate"));
  columns.push({
    key: "freq", label: "Boards", align: "right", width: 104, defaultDir: "desc",
    sortFn: (a, b) => (a.n || 0) - (b.n || 0),
    cell: (r) => <Frequency n={r.n} rate={r.play_rate} />,
  });
  if (rows.some((r) => r.change?.delta != null)) columns.push({
    key: "change", label: "Change", align: "right", width: 96,
    missing: (r) => r.change?.delta == null,
    sortFn: (a, b) => (a.change?.delta ?? 0) - (b.change?.delta ?? 0),
    cell: (r) => <PlaceChange change={r.change} />,
  });
  return columns;
}

/**
 * Dense sortable tier table, shared by the Units, Items and Traits tabs.
 *
 * Every stats tab used to render its own bespoke card list, which meant the
 * same measurement (placement, sample, play rate) was laid out three different
 * ways and could only be sorted by whatever that tab happened to offer. One
 * table means one reading and one set of sort affordances.
 *
 * Column shape:
 *   key         unique id, also the sort key
 *   label       header text
 *   align       "left" (default) | "right" | "center"
 *   width       optional fixed width
 *   sortFn      (a, b) => number, ascending. Omit for an unsortable column.
 *   defaultDir  direction a fresh click on this header uses (default "asc")
 *   cell        (row) => node
 *
 * `pinLast` keeps rows that have no measurement at the bottom under every
 * sort, rather than letting them scatter through the ranking as zeroes.
 */
export function StatTable({
  columns, rows, rowKey, sort, onSortChange, summary,
  expanded, onToggleRow, renderDetail, pinLast, emptyMessage = "Nothing matches this filter.",
}) {
  const [moreColumns, setMoreColumns] = useState(false);
  const secondary = (col) => col !== columns[0] && !["tier", "place", "top4_rate"].includes(col.key);
  const hasExtraColumns = columns.some((col) => secondary(col) && !["freq", "win_rate"].includes(col.key));
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    const out = [...rows];
    if (!col?.sortFn) return out;
    const dir = sort.dir === "desc" ? -1 : 1;
    out.sort((a, b) => {
      if (pinLast) {
        const pa = pinLast(a), pb = pinLast(b);
        if (pa !== pb) return pa ? 1 : -1;
      }
      if (col.missing && col.missing(a) !== col.missing(b)) return col.missing(a) ? 1 : -1;
      return col.sortFn(a, b) * dir;
    });
    return out;
  }, [rows, columns, sort, pinLast]);

  const headerClick = (col) => {
    if (!col.sortFn) return;
    if (sort?.key === col.key) {
      onSortChange({ key: col.key, dir: sort.dir === "asc" ? "desc" : "asc" });
    } else {
      onSortChange({ key: col.key, dir: col.defaultDir || "asc" });
    }
  };

  const alignClass = { right: "text-right", center: "text-center" };

  if (sorted.length === 0) {
    return <p role="status" className="db-empty">{emptyMessage}</p>;
  }

  return (
    <>
      <div className="db-summary">
        <span role="status">{summary}</span>
        {columns.some(secondary) && (
          <button className="more-columns" data-phone-only={!hasExtraColumns || undefined}
                  aria-pressed={moreColumns} onClick={() => setMoreColumns(!moreColumns)}>
            {moreColumns ? "Show fewer columns" : "Show all columns"}
          </button>
        )}
      </div>
      <div className={`stat-grid-wrap scroll-thin ${moreColumns ? "" : "compact-stats"}`}>
      <table>
        <thead>
          <tr className="border-b" style={{ borderColor: "var(--line)" }}>
            {columns.map((col) => {
              const active = sort?.key === col.key;
              const Arrow = !col.sortFn ? null : !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
              return (
                <th key={col.key} scope="col" data-column={col.key} data-secondary={secondary(col) || undefined}
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    style={{ width: col.width }}
                    className={`px-3 py-2.5 font-medium ${alignClass[col.align] || "text-left"}`}>
                  <button
                    onClick={() => headerClick(col)}
                    disabled={!col.sortFn}
                    className={`inline-flex items-center gap-1 ${
                      col.sortFn ? "cursor-pointer" : "cursor-default"}`}
                    style={{ color: active ? "var(--text)" : "var(--dim)" }}>
                    {col.label}
                    {Arrow && <Arrow size={12} style={{ color: active ? "var(--accent)" : "var(--muted)" }} />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>

        {sorted.map((row) => {
          const key = rowKey(row);
          const isOpen = expanded?.has(key);
          const label = row.units ? `${row.name} · ${row.units} ${row.units === 1 ? "unit" : "units"}` : row.name || key;
          return (
            <tbody key={key}>
              <tr onClick={renderDetail ? () => onToggleRow(key) : undefined}
                  className={`border-b row-hover ${renderDetail ? "cursor-pointer" : ""}`}
                  style={{ borderColor: "var(--line)", background: isOpen ? "var(--raised)" : undefined }}>
                {columns.map((col, i) => (
                  <td key={col.key} data-column={col.key} data-secondary={secondary(col) || undefined} className={`px-3 py-2 ${alignClass[col.align] || "text-left"}`}>
                    {secondary(col) && <span aria-hidden="true" className="db-column-label">{col.label}</span>}
                    {i === 0 && renderDetail ? (
                      <div className="row-heading">
                        <button className="row-toggle" aria-expanded={!!isOpen}
                                aria-label={`${isOpen ? "Close" : "Open"} details for ${label}`}
                                onClick={(e) => { e.stopPropagation(); onToggleRow(key); }}>
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                        {col.cell(row)}
                      </div>
                    ) : col.cell(row)}
                  </td>
                ))}
              </tr>
              {isOpen && renderDetail && (
                <tr className="border-b db-detail" style={{ borderColor: "var(--line)" }}>
                  <td colSpan={columns.length} className="px-3 pt-1 pb-4"
                      style={{ background: "var(--bg)" }}>
                    {renderDetail(row)}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
      </div>
    </>
  );
}
