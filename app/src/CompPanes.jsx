import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Search, Trophy, Users } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { COST_COLORS, num, pct } from "./table.jsx";
import "./comp-insights.css";

function Place({ value, average }) {
  const color = value < average - 0.15 ? "var(--signal)" : value > average + 0.15 ? "var(--danger)" : undefined;
  return <strong style={{ color }}>{value?.toFixed(2) ?? "—"}</strong>;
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
function Browser({ kind, entries, first, columns, row, children }) {
  const [selected, select] = useState(first);
  const [query, setQuery] = useState("");
  const results = entries.filter(e => e.label.toLowerCase().includes(query.trim().toLowerCase()));
  const index = Math.max(0, results.findIndex(e => e.key === selected));
  const current = results[index];
  const start = Math.floor(index / PAGE) * PAGE;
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
                     onChange={e => setQuery(e.target.value)} />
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

export function ItemsPane({ view, itemMeta, championMeta }) {
  const entries = (view.top_items || []).map(i => ({
    ...i, key: i.id, label: itemMeta?.[i.id]?.name || i.name || i.id,
    caption: num(i.n) + " Copies",
  }));
  if (!entries.length) return <p className="ci-note">Too few items were recorded to compare.</p>;
  const art = (item, size) => (
    <ItemIcon src={itemMeta?.[item.id]?.icon || item.icon} name={item.label}
              size={size} meta={itemMeta?.[item.id]} />
  );
  return (
    <Browser kind="Item" entries={entries} first={entries[0].key} columns={["Copies", "Avg. Place"]}
             row={i => <>
               <span>{art(i, 30)}{i.label}</span>
               <span>{num(i.n)}</span>
               <Place value={i.avg} average={view.avg_placement} />
             </>}>
      {item => {
        const holders = [...(item.holders || [])].sort((a, b) => b.n - a.n);
        const recipe = itemMeta?.[item.id]?.recipe;
        const other = item.n - holders.reduce((sum, h) => sum + h.n, 0);
        return <>
          <div className="ci-title">
            {art(item, 43)}
            <div>
              <h3>{item.label}</h3>
              <p>{item.caption} · {item.avg?.toFixed(2)} Avg. Place</p>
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
              <div className="ci-row ci-label">
                <span>Holder</span><span>Copies</span><span>Share</span><span>Avg. Place</span>
              </div>
              {holders.map(h => (
                <div className="ci-row" key={h.id}>
                  <Unit unit={h} championMeta={championMeta} />
                  <span>{num(h.n)}</span><span>{pct(h.n / item.n)}</span>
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

export function TraitsPane({ view, traitMeta, championMeta }) {
  // The pipeline reports a modal count and its average, not an all-count
  // average. Pair each placement only with its corresponding count.
  const entries = (view.traits || []).map(t => ({
    ...t, key: t.name, label: traitMeta?.[t.name]?.name || t.display || t.name,
    caption: pct(t.pct) + " of Boards",
  }));
  if (!entries.length) return <p className="ci-note">No trait counts are available for these boards.</p>;
  // Unique one-unit traits often lead the list. Open a comparison if available.
  const first = entries.find(t => t.levels?.length > 1) || entries[0];
  const badge = (t, size) => (
    <TraitBadge name={t.label} meta={traitMeta?.[t.name]} size={size} showName={false} />
  );
  return (
    <Browser kind="Trait" entries={entries} first={first.key} columns={["Usual Count", "Board Share"]}
             row={t => <>
               <span>{badge(t, 23)}{t.label}</span>
               <span>{t.units}</span>
               <strong>{pct(t.pct)}</strong>
             </>}>
      {trait => {
        const champions = (view.units || []).filter(u => championMeta?.[u.id]?.traits?.includes(trait.label));
        return <>
          <div className="ci-title">
            {badge(trait, 36)}
            <div>
              <h3>{trait.label}</h3>
              <p>{trait.caption} · Usually {trait.units} {trait.label}</p>
            </div>
          </div>
          {champions.length > 0 && (
            <div className="ci-team">
              <span>Common Units</span>
              {champions.map(u => <Unit unit={u} championMeta={championMeta} key={u.id} />)}
            </div>
          )}
          <div className="ci-row ci-label">
            <span>Trait Count</span><span>Boards</span><span>Share</span><span>Avg. Place</span>
          </div>
          {(trait.levels || []).map(l => (
            <div className="ci-row ci-level" data-modal={l.units === trait.units} key={l.units}>
              <span>
                <strong>{l.units}</strong>
                <span className="ci-track"><span style={{ width: pct(l.pct) }} /></span>
              </span>
              <span>{num(l.n)}</span><span>{pct(l.pct)}</span>
              <Place value={l.avg} average={view.avg_placement} />
            </div>
          ))}
          <p className="ci-note">Shares use all {num(view.boards)} boards. Counts seen on fewer than 12 boards are excluded.</p>
        </>;
      }}
    </Browser>
  );
}

export function StatsPane({ view, comp, contested = [] }) {
  const hist = view.placements || [];
  const max = Math.max(...hist.map(h => h.pct), 0.01);
  const contestedRate = contested.reduce((sum, c) => sum + (c.others > 0 ? c.pct : 0), 0);
  const top = hist.filter(h => h.place <= 4).reduce((sum, h) => sum + h.n, 0);
  return (
    <div className="ci">
      <div className="ci-grid ci-stats">
        <section className="ci-panel">
          <h3><Trophy size={17} /> Placement Distribution</h3>
          <dl className="ci-facts">
            <div><dt>Avg. Place</dt><dd>{comp.avg_placement?.toFixed(2)}</dd></div>
            <div><dt>Win Rate</dt><dd>{pct(comp.win_rate)}</dd></div>
            <div><dt>Top 4 Rate</dt><dd>{pct(comp.top4_rate)}</dd></div>
          </dl>
          {hist.length ? <>
            <div className="ci-hist">
              {hist.map(h => (
                <div key={h.place} data-top={h.place <= 4} title={num(h.n) + " Boards"}>
                  <span>{pct(h.pct)}</span>
                  <i style={{ height: 110 * h.pct / max }} />
                  <strong>{h.place}{["th", "st", "nd", "rd"][h.place] || "th"}</strong>
                </div>
              ))}
            </div>
            <p className="ci-note">{num(top)} of {num(view.boards)} boards finished in the top four.</p>
          </> : <p className="ci-note">Individual placements are unavailable for this sample.</p>}
        </section>
        <section className="ci-panel">
          <h3><Users size={18} /> Lobby Competition</h3>
          {contested.length ? <>
            <p className="ci-summary">
              <strong>{pct(contestedRate)}</strong> of boards faced at least one other player running this comp.
            </p>
            <div className="ci-competition">
              {contested.map(c => (
                <div key={c.others}>
                  <span>{c.others === 0 ? "Uncontested" : c.others + (c.others === 1 ? " Rival" : " Rivals")}</span>
                  <span className="ci-track"><span style={{ width: pct(c.pct) }} /></span>
                  <strong>{pct(c.pct)}</strong>
                </div>
              ))}
            </div>
            <p className="ci-note">Rivals share this comp’s carry and main trait. Other comps can still compete for individual champions.</p>
          </> : <p className="ci-note">Too few shared lobbies to measure competition.</p>}
        </section>
      </div>
    </div>
  );
}
