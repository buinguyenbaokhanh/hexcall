import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Layers3, Plus, Search, TrendingUp, Trophy, Users } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { COST_COLORS, num, pct } from "./table.jsx";
import { matchesSearch, metricColor } from "./compRanking.js";
import { levelPercent, modalTrait, reportedItems } from "./compEvidence.js";
import { PlacementConfidence } from "./RankingStats.jsx";
import "./comp-insights.css";

function Place({ value, average }) {
  const diff = value - average;
  const color = diff < -0.15 ? "var(--signal)" : diff > 0.15 ? "var(--danger)" : undefined;
  const title = Number.isFinite(diff) && Math.abs(diff) > 0.005 ?
    Math.abs(diff).toFixed(2) + " places " + (diff < 0 ? "better" : "worse") + " than the comp average" : undefined;
  return <strong style={{ color }} title={title}>{value?.toFixed(2) ?? "—"}</strong>;
}

function Unit({ unit, championMeta }) {
  const meta = championMeta?.[unit.id];
  const name = meta?.name || unit.name || unit.id;
  return (
    <ChampionButton className="ci-champ" unitId={unit.id} name={name}>
      <span style={{ "--cost": COST_COLORS[meta?.cost] || "var(--faint)" }}>
        <ChampionIcon src={meta?.icon || unit.icon} size={32} name={name} />
      </span>
      {name}
    </ChampionButton>
  );
}

// Keep the selected entry in view when filtering or paging. A native picker
// replaces the list on small screens so the comparison stays beside its context.
const PAGE = 6;
function Browser({ kind, entries, first, columns, row, children, onChange }) {
  const [selected, setSelected] = useState(first);
  const [query, setQuery] = useState("");
  const results = entries.filter(e => matchesSearch(e.label, query));
  const index = Math.max(0, results.findIndex(e => e.key === selected));
  const current = results[index];
  const start = Math.floor(index / PAGE) * PAGE;
  function select(key) {
    setSelected(key);
    onChange?.(key);
  }
  function search(value) {
    setQuery(value);
    const filtered = entries.filter(e => matchesSearch(e.label, value));
    if (filtered.length && !filtered.some(e => e.key === selected)) select(filtered[0].key);
  }
  return (
    <div className="ci">
      <div className="ci-grid">
        <div className="ci-panel ci-index">
          <div className="ci-toolbar">
            <h3>{kind}s</h3>
            <label>
              <Search size={15} />
              <input type="search" placeholder={kind === "Item" ? "Find an Item" : "Find a Trait"}
                     aria-label={"Search Comp " + kind + "s"} value={query}
                     onChange={e => search(e.target.value)} />
            </label>
          </div>
          <div className="ci-line ci-label">
            <span>{kind}</span><span>{columns[0]}</span><span>{columns[1]}</span>
          </div>
          {results.slice(start, start + PAGE).map(entry => (
            <button type="button" key={entry.key} className="ci-line ci-pick"
                    aria-pressed={entry === current} onClick={() => select(entry.key)}>
              {row(entry)}
              <ChevronRight size={15} />
            </button>
          ))}
          {results.length > PAGE && (
            <div className="ci-page">
              <span>{start + 1}–{Math.min(start + PAGE, results.length)} of {results.length} {kind}s</span>
              <button type="button" aria-label={"Previous " + kind + "s"} disabled={!start}
                      onClick={() => select(results[start - PAGE].key)}><ChevronLeft size={17} /></button>
              <button type="button" aria-label={"Next " + kind + "s"} disabled={start + PAGE >= results.length}
                      onClick={() => select(results[start + PAGE].key)}><ChevronRight size={17} /></button>
            </div>
          )}
        </div>
        <label className="ci-picker">{kind}
          <select value={current?.key || ""} onChange={e => { setQuery(""); select(e.target.value); }}>
            {!current && <option value="">Choose {kind}</option>}
            {entries.map(e => <option key={e.key} value={e.key}>{e.label}</option>)}
          </select>
        </label>
        <section className="ci-panel ci-profile" aria-live="polite">
          {current ? children(current) : <p className="ci-note">No matches. Try a shorter name.</p>}
        </section>
      </div>
    </div>
  );
}

export function ItemsPane({ view, comp, stats, itemMeta, championMeta, initialItem, initialHolder, selectedItem = initialItem, onItemChange }) {
  const entries = reportedItems(comp, view).map(i => ({
    ...i, key: i.id, label: itemMeta?.[i.id]?.name || i.name || stats.item_names?.[i.id] || i.id,
    caption: num(i.n) + " Copies",
  }));
  if (!entries.length) return <p className="ci-note">Too few items were recorded to compare.</p>;
  const most = Math.max(...entries.map(i => i.n), 1);
  const holderName = h => championMeta?.[h.id]?.name || h.name || stats.champion_names?.[h.id] || h.id;
  const art = (item, size) => (
    <ItemIcon src={itemMeta?.[item.id]?.icon || item.icon || stats.item_icons?.[item.id]} name={item.label}
              size={size} meta={itemMeta?.[item.id]} />
  );
  return (
    <Browser kind="Item" entries={entries} first={selectedItem || entries[0].key} onChange={onItemChange} columns={["Copies", "Avg. Place"]}
             row={i => <>
               <span>{art(i, 30)}{i.label}</span>
               <span className="ci-volume">{num(i.n)}
                 <span className="ci-track"><span style={{ width: pct(i.n / most) }} /></span>
               </span>
               <Place value={i.avg} average={view.avg_placement} />
             </>}>
      {item => {
        const holders = [...(item.holders || [])].sort((a, b) => b.n - a.n);
        // The advisor's pick belongs to one item. Only use evidence from this view.
        const pick = initialHolder && item.id === initialItem
          ? holders.find(h => h.id === initialHolder && h.n > 0) : null;
        const featured = pick || holders[0];
        const recipe = itemMeta?.[item.id]?.recipe;
        const other = item.n - holders.reduce((sum, h) => sum + h.n, 0);
        return <>
          <div className="ci-title">
            {art(item, 43)}
            <div>
              <h3>{item.label}</h3>
              <p>{item.caption}{item.avg != null && " · " + item.avg.toFixed(2) + " Avg. Place"}</p>
            </div>
          </div>
          {!!recipe?.length && (
            <div className="ci-recipe">
              {recipe.map((part, index) => (
                <React.Fragment key={index}>
                  {index > 0 && <Plus size={14} />}
                  <span><ItemIcon src={part.icon} name={part.name} size={23} meta={itemMeta?.[part.id]} />{part.name}</span>
                </React.Fragment>
              ))}
            </div>
          )}
          {holders.length > 0 ? (
            <>
              <p className="ci-answer">
                {pick && "Build Advisor · "}
                <strong>{holderName(featured)}</strong>
                {" held "}<b>{num(featured.n)} of {num(item.n)}</b> copies in this comp.
                {pick && holders[0].n > pick.n && <span className="ci-overall">
                  Most common across variants · <b>{holderName(holders[0])}</b> ({num(holders[0].n)} copies)
                </span>}
              </p>
              <div className="ci-row ci-label">
                <span>Holder</span><span>Copies</span><span>Share</span><span>Avg. Place</span>
              </div>
              {holders.map(h => (
                <div className="ci-row" key={h.id} aria-current={h === pick || undefined}>
                  <Unit unit={{ ...h, name: holderName(h), icon: h.icon || stats.champion_icons?.[h.id] }} championMeta={championMeta} />
                  <span>{num(h.n)}</span>
                  <span className="ci-volume">{pct(h.n / item.n)}
                    <span className="ci-track"><span style={{ width: pct(h.n / item.n) }} /></span>
                  </span>
                  <Place value={h.avg} average={view.avg_placement} />
                </div>
              ))}
              {other > 0 && <div className="ci-row ci-other">
                <span>Other Holders</span><span>{num(other)}</span><span>{pct(other / item.n)}</span><span>—</span>
              </div>}
            </>
          ) : <p className="ci-note">No champion held this item often enough to compare.</p>}
          <p className="ci-note">Each copy counts separately. Compare placements with the comp average of {view.avg_placement?.toFixed(2)}. Lower is better.</p>
        </>;
      }}
    </Browser>
  );
}

export function TraitsPane({ view, traitMeta, championMeta, comp, lineup, level }) {
  // The pipeline reports a modal count and its average, not an all-count
  // average. Pair each placement only with its corresponding count.
  const entries = (view.traits || []).map(t => ({
    ...t, key: t.name, label: traitMeta?.[t.name]?.name || t.display || t.name,
    caption: pct(t.pct) + " of Boards",
  }));
  if (!entries.length) return <p className="ci-note">No trait counts are available for these boards.</p>;
  const first = entries.find(t => t.name === comp.main_trait?.id || t.label === comp.main_trait?.name)
    || entries.find(t => t.levels?.length > 1) || entries[0];
  const displayed = lineup?.length && lineup.every(id => Array.isArray(championMeta[id]?.traits))
    ? [...new Set(lineup)].map(id => championMeta[id]) : null;
  const badge = (t, size) => (
    <TraitBadge name={t.label} meta={traitMeta?.[t.name]} size={size} showName={false} />
  );
  return (
    <Browser kind="Trait" entries={entries} first={first.key} columns={["Most Used", "Active On"]}
             row={t => <>
               <span>{badge(t, 23)}{t.label}</span>
               <span>{t.units}{t.label === "K/DA" && "★"}</span>
               <span className="ci-volume">{pct(t.pct)}
                 <span className="ci-track"><span style={{ width: pct(t.pct) }} /></span>
               </span>
             </>}>
      {trait => {
        const champions = (view.units || []).filter(u => championMeta?.[u.id]?.traits?.includes(trait.label));
        const matching = displayed?.filter(u => u.traits.includes(trait.label));
        const modal = modalTrait(trait, view.boards);
        return <>
          <div className="ci-title">
            {badge(trait, 36)}
            <div>
              <h3>{trait.label}</h3>
              <p>Active on {trait.caption.toLowerCase()} across all reported counts</p>
            </div>
          </div>
          {modal && <div className="ci-answer ci-trait-scope">
            {matching && <div>
              <span>Displayed Lineup{level && " · Lv. " + level}</span>
              <strong>{matching.length} {trait.label} {matching.length === 1 ? "champion" : "champions"}</strong>
              {matching.map(u => u.name).join(" · ") || "No matching champions"}
            </div>}
            <div>
              <span>This Comp · Final Boards</span>
              <strong>{modal.units}{trait.label === "K/DA" && "★"} {trait.label} most common</strong>
              {num(modal.n)} of {num(view.boards)} boards ({pct(modal.pct)})
            </div>
          </div>}
          {matching && <p className="ci-note ci-count-help">{trait.label === "K/DA"
            ? "The lineup shows natural K/DA members. Ranked totals count their combined stars, including Sona if she chooses K/DA."
            : "The lineup counts champions. Ranked totals include other lineups, emblems and trait bonuses."}</p>}
          {champions.length > 0 && (
            <div className="ci-team">
              <span>Common Units</span>
              {champions.map(u => <Unit unit={u} championMeta={championMeta} key={u.id} />)}
            </div>
          )}
          <div className="ci-row ci-label">
            <span>{trait.label === "K/DA" ? "Total Stars" : "Trait Count"}</span><span>Boards</span><span>Share</span><span>Avg. Place</span>
          </div>
          {(trait.levels || []).map(l => (
            <div className="ci-row ci-level" data-modal={l.units === trait.units} key={l.units}>
              <span>
                <strong>{l.units}{trait.label === "K/DA" && "★"}</strong>
                <span className="ci-track"><span style={{ width: pct(l.pct) }} /></span>
              </span>
              <span>{num(l.n)}</span><span>{pct(l.n / view.boards)}</span>
              <Place value={l.avg} average={view.avg_placement} />
            </div>
          ))}
          <p className="ci-note">Counts seen on fewer than 12 boards are omitted, including from the active rate.</p>
        </>;
      }}
    </Browser>
  );
}

function PlacementChart({ hist, total }) {
  const peak = Math.max(...hist.map(h => h.n), 1);
  const top = hist.filter(h => h.place <= 4).reduce((n, h) => n + h.n, 0);
  const bottom = hist.filter(h => h.place >= 7).reduce((n, h) => n + h.n, 0);
  const wins = hist.find(h => h.place === 1)?.n ?? 0;
  const measures = [
    ["Top 4", top, metricColor("top4_rate", top / total)],
    ["1st Place", wins, metricColor("win_rate", wins / total)],
    ["Bottom 2", bottom, "var(--danger)"],
  ];
  return <>
    <dl className="ci-facts">
      {measures.map(([name, n, color]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd style={{ color }}>{pct(n / total)}<small>{num(n)} {n === 1 ? "Board" : "Boards"}</small></dd>
        </div>
      ))}
    </dl>
    <div className="ci-hist">
      {hist.map(h => (
        <div key={h.place} data-top={h.place <= 4} data-bottom={h.place >= 7}
             title={num(h.n) + " of " + num(total) + " Boards"}>
          <span>{pct(h.n / total)}</span>
          <i style={{ height: 85 * h.n / peak }} />
          <strong>{h.place}{["th", "st", "nd", "rd"][h.place] || "th"}</strong>
        </div>
      ))}
    </div>
    <p className="ci-note">Wins count toward the top four. {num(bottom)} of {num(total)} boards finished seventh or eighth.</p>
  </>;
}

function PlacementChange({ stats, sig }) {
  const change = stats?.place_change?.comps?.[sig];
  const windows = stats?.trend_window;
  if (!change || !windows?.previous?.length || !windows.current?.length) return null;
  const day = (s) => new Date(s).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  const period = (dates) => day(dates[0]) + (dates.length > 1 ? " – " + day(dates.at(-1)) : "");
  const delta = change.delta;
  return <section className="ci-panel ci-change">
    <h3><TrendingUp size={17} /> Recent Avg. Place</h3>
    {[[windows.previous, change.prev, change.n_prev], [windows.current, change.curr, change.n_curr]].map(([dates, value, n]) =>
      <div key={dates[0]}>
        <span>{period(dates)}</span>
        <strong>{value.toFixed(2)}</strong>
        <small>{num(n)} Boards</small>
      </div>
    )}
    <b style={{ color: Math.abs(delta) < 0.005 ? "var(--muted)" : delta < 0 ? "var(--signal)" : "var(--danger)" }}>
      {Math.abs(delta) < 0.005 ? "Steady" : Math.abs(delta).toFixed(2) + " places " + (delta < 0 ? "better" : "worse")}
    </b>
  </section>;
}

function SharedCarry({ stats, comp, view }) {
  const carry = view.carries?.[0] || comp.board?.find(u => u.carry);
  const other = stats?.champion_comps?.[carry?.id]
    ?.filter(row => row.comp !== comp.sig && stats.comp_names?.[row.comp] && stats.comps?.[row.comp]?.n >= row.n)
    .sort((a,b) => b.n - a.n).slice(0, 2);
  if (!other?.length) return null;
  return <div className="ci-shared">
    <h4>Other Comps Using {stats.champion_names?.[carry.id] || carry.name || "This Carry"}</h4>
    {other.map(row => (
      <div key={row.comp}><span>{stats.comp_names[row.comp]}</span>
        <span>{num(row.n)} of {num(stats.comps[row.comp].n)} boards</span>
      </div>
    ))}
  </div>;
}

export function StatsPane({ view, comp, stats, contested = [], commonFinish }) {
  const hist = view.placements || [];
  const total = view.boards ?? comp.n;
  const filtered = view.carry_changed != null || (comp.n != null && total !== comp.n);
  const contestedRate = Math.min(1, contested.reduce((sum, c) => sum + (c.others > 0 ? c.pct : 0), 0));
  const avg = view.avg_placement ?? comp.avg_placement;
  return (
    <div className="ci">
      <div className="ci-context">
        <Layers3 size={17} aria-hidden />
        <p><strong>{commonFinish?.level > 0 ? <>
          {commonFinish.all ? "All " + num(total) + " boards" : levelPercent(commonFinish.pct) + " of " + num(total) + " boards"} finished at level {commonFinish.level}.
        </> : num(total) + " final boards."}</strong>{" "}
          Results include lineup variants with the same carry and main trait. They can’t tell you how often players who aimed for this comp reached it.</p>
      </div>
      <div className="ci-grid ci-stats">
        <section className="ci-panel">
          <div className="ci-stats-head">
            <h3><Trophy size={17} /> Placement Distribution</h3>
            <span><strong>{avg?.toFixed(2)}</strong> Avg. Place</span>
          </div>
          {hist.length === 8 && total > 0 && hist.reduce((sum, h) => sum + h.n, 0) === total ? <PlacementChart hist={hist} total={total} /> :
            <p className="ci-note">Individual placements are unavailable for this sample.</p>}
          <PlacementConfidence comp={comp} view={view} />
        </section>
        <section className="ci-panel">
          <h3><Users size={18} /> Same Comp in the Lobby</h3>
          {contested.length ? <>
            <p className="ci-summary">
              <strong>{pct(contestedRate)}</strong> of {filtered ? "all " + num(comp.n) + " comp boards" : "boards"} faced another player with the same carry and main trait.
            </p>
            <div className="ci-competition">
              {contested.map(c => (
                <div key={c.others} data-clear={c.others === 0}>
                  <span>{c.others === 0 ? "No Rival" : c.others + (c.others === 1 ? " Rival" : " Rivals")}</span>
                  <span className="ci-track"><span style={{ width: pct(c.pct) }} /></span>
                  <strong>{pct(c.pct)}</strong>
                </div>
              ))}
            </div>
          </> : <p className="ci-note">Too few shared lobbies to measure competition.</p>}
          <SharedCarry stats={stats} comp={comp} view={view} />
          <p className="ci-note">Scout for shared champions too. Players running other comps can still buy your carry.</p>
        </section>
      </div>
      {!filtered && <PlacementChange stats={stats} sig={comp.sig} />}
    </div>
  );
}
