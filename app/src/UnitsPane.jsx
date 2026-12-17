import React, { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Crown, Search, X } from "lucide-react";
import { ChampionIcon, ItemButton, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { COST_COLORS, pct } from "./table.jsx";
import { unitGuide } from "./unitGuide.js";
import { matchesSearch, metricColor } from "./compRanking.js";
import "./units-guide.css";

const PAGE_SIZE = 6;
const place = (n) => Number.isFinite(n) ? n.toFixed(2) : "—";
const count = (n) => n?.toLocaleString() ?? "—";

export function UnitPortrait({ unit, size = 40 }) {
  // Only pass an observed set to the inspector. The individual item picks
  // in the guide may have been equipped on different boards.
  const context = unit.tiers ? { ...unit.builds?.[0], star: unit.tiers[0]?.[0], carry: unit.carry } :
    unit.items?.every((id) => typeof id === "string") ? unit : undefined;
  return (
    <ChampionButton unitId={unit.id} unit={context} name={unit.name} className="ug-portrait"
                    style={{ "--unit-color": COST_COLORS[unit.cost] || "var(--faint)" }}>
      <ChampionIcon src={unit.icon} name={unit.name} size={size} />
    </ChampionButton>
  );
}

function Stars({ level }) {
  return level ? <span className="ug-tier" data-stars={level} aria-label={level + " Star"}>
    {"★".repeat(Number(level))}
  </span> : "—";
}

function Recipe({ recipe, itemMeta }) {
  return <span className="ug-recipe">
    {recipe?.length ? recipe.map((part, i) => (
      <Fragment key={i}>
        {i > 0 && <span>+</span>}
        <ItemIcon size={21} src={part.icon} name={part.name} meta={itemMeta[part.id]} />
      </Fragment>
    )) : "—"}
  </span>;
}

function Result({ value }) {
  return <strong style={{ color: metricColor("avg_placement", value) }}>{place(value)}</strong>;
}

function Frequency({ rate }) {
  return <span className="ug-frequency">
    <span aria-hidden="true"><i style={{ width: pct(rate) }} /></span>
    {pct(rate)}
  </span>;
}

function UnitResults({ unit }) {
  const [byItems, setByItems] = useState(false);
  const counts = unit.item_counts || [];
  // Each published item-count bucket divides copies by unique boards.
  // Dividing by the sum instead gives shares of all reported copies, even
  // when multiple copies of this champion appeared on the same board.
  const total = counts.reduce((n, row) => n + row.pct, 0);
  if (!unit.tiers.length && !total) return null;
  const equipment = byItems || !unit.tiers.length;
  return <div className="ug-stars">
    <div className="ug-head">
      <span className="ug-switch">
        {!!unit.tiers.length && <button type="button" aria-pressed={!equipment}
          onClick={() => setByItems(false)}>Star Level</button>}
        {total > 0 && <button type="button" aria-pressed={equipment}
          onClick={() => setByItems(true)}>Items Held</button>}
      </span>
      <span>Share</span><span>Avg. Place</span>
    </div>
    {equipment ? [...counts].reverse().map(row => (
      <div key={row.items}>
        <span>{row.items} {row.items === 1 ? "Item" : "Items"}</span>
        <Frequency rate={row.pct / total} /><Result value={row.avg} />
      </div>
    )) : unit.tiers.map(([level, v]) => (
      <div key={level}>
        <Stars level={level} /><Frequency rate={v.pct} /><Result value={v.avg} />
      </div>
    ))}
    {equipment && <p>Shares use reported copies. Rare item counts are omitted.</p>}
  </div>;
}

function ItemSets({ builds, itemMeta }) {
  const [picked, setPicked] = useState(null);
  const recipe = itemMeta[picked?.id]?.recipe;
  return <div className="ug-sets">
    <div className="ug-head"><span>Equipped Together</span><span>Copies</span><span>Avg. Place</span></div>
    {[...builds].sort((a, b) => b.n - a.n).map((b, index) => (
      <div key={index}>
        <span>{b.items.map((id, i) => {
          const name = itemMeta[id]?.name || b.names?.[i] || id;
          return <button type="button" key={i} aria-label={"Inspect " + name} aria-pressed={picked?.id === id}
                         onClick={() => setPicked(picked?.id === id ? null : { id, name })}>
            <ItemIcon size={29} meta={itemMeta[id]} name={name} src={itemMeta[id]?.icon || b.icons?.[i]} />
          </button>;
        })}</span>
        <span>{count(b.n)}</span><Result value={b.avg} />
      </div>
    ))}
    {picked ? <p className="ug-set-recipe">
      <strong>{picked.name}</strong>
      {recipe?.length ? <><Recipe recipe={recipe} itemMeta={itemMeta} />{recipe.map(r => r.name).join(" + ")}</> :
        "No recipe recorded."}
    </p> : <p>Each row shows an exact combination. Select an item to check its recipe.</p>}
  </div>;
}

function UnitDetail({ unit, itemMeta, item, filter, onPickItem }) {
  const [sets, setSets] = useState(false);
  const picks = unit.items.slice(0, 3);
  const showRecipe = picks.some((i) => i.meta?.recipe?.length);
  const builds = unit.builds || [];
  return (
    <section className="ug-detail" aria-label={unit.name + " Details"}
             style={{ "--unit-color": COST_COLORS[unit.cost] || "var(--accent)" }}>
      <header>
        <UnitPortrait unit={unit} size={52} />
        <div className="ug-identity">
          <h4>{unit.name}</h4>
          <p>{[unit.cost && unit.cost + " Gold", unit.role].filter(Boolean).join(" · ")}</p>
          {unit.traits?.length > 0 && <p>{unit.traits.join(" · ")}</p>}
        </div>
        {unit.avg_placement != null && <div className="ug-average">
          <b style={{ color: metricColor("avg_placement", unit.avg_placement) }}>{place(unit.avg_placement)}</b>
          Avg. Place{unit.n > 0 && <small>{count(unit.n)} Boards</small>}
        </div>}
      </header>
      <UnitResults unit={unit} />
      {builds.length > 0 && <div className="ug-sets-tabs ug-switch">
        <button type="button" aria-pressed={!sets} onClick={() => setSets(false)}>Popular Items</button>
        <button type="button" aria-pressed={sets} onClick={() => setSets(true)}>Item Sets ({builds.length})</button>
      </div>}
      {sets && builds.length ? <ItemSets builds={builds} itemMeta={itemMeta} /> :
      <div className="ug-items" data-recipes={showRecipe}>
        <div className="ug-head">
          <span>{builds.length ? "Item" : "Popular Items"}</span>{showRecipe && <span>Recipe</span>}<span>Copies</span>
        </div>
        {picks.map((pick) => (
          <button key={pick.id} type="button" onClick={() => filter(pick.id === item?.id ? "" : pick.id)}
                  aria-pressed={pick.id === item?.id}
                  aria-label={pick.id === item?.id ? "Show All Units" : "See Holders for " + pick.name}>
            <span><ItemIcon src={pick.icon} name={pick.name} size={26} meta={pick.meta} />{pick.name}</span>
            {showRecipe && <Recipe recipe={pick.meta?.recipe} itemMeta={itemMeta} />}
            <strong>{count(pick.copies)}</strong>
          </button>
        ))}
        {picks.length > 0 ? <p>Each item is counted separately. Select one to see its holders.</p>
          : <p className="ug-no-items">No item was reported often enough for {unit.name} in this comp.</p>}
      </div>}
      {item && onPickItem && <button type="button" className="ug-view-item" onClick={() => onPickItem(item.id)}>
        View {item.name} Details <ChevronRight size={14} />
      </button>}
    </section>
  );
}

function GuideTitle({ item, triples, roster, boards }) {
  if (item) {
    const first = item.holders[0];
    return <div>
      <h3><ItemIcon src={item.icon} name={item.name} size={24} meta={item.meta} />{item.name} Holders</h3>
      <p><strong>{first.unit.name}</strong> held {count(first.copies)}{item.total ? " of " + count(item.total) : ""} copies in this comp.</p>
    </div>;
  }
  if (triples) return <div>
    <h3>3-Star Targets</h3>
    <p>Ranked by the share of each champion’s copies that reached three stars.</p>
  </div>;
  const [first, next] = roster;
  return <div>
    <h3>{first?.carry ? "Build Around " + first.name : "Champion Guide"}</h3>
    {first?.carry && next?.n && boards ?
      <p><strong>{next.name}</strong> was the most common partner on {count(next.n)} of {count(boards)} boards.</p>
      : <p>Select a champion to compare star levels and item choices.</p>}
  </div>;
}

export default function UnitsPane({ view, championMeta, itemMeta = {}, onPickItem }) {
  const { roster, triples, items } = useMemo(() => unitGuide(view, championMeta, itemMeta), [view, championMeta, itemMeta]);
  const [itemId, setItemId] = useState("");
  const [query, setQuery] = useState("");
  const [three, setThree] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const [narrow, setNarrow] = useState(false);
  const guide = useRef(null);
  const reveal = useRef(false);
  const item = items.find((i) => i.id === itemId);
  const candidates = three ? triples : roster;
  const list = item ? item.holders.map((h) => h.unit) : candidates.filter(u =>
    matchesSearch([u.name, u.role, ...(u.traits || [])].filter(Boolean).join(" "), query));
  const start = page * PAGE_SIZE;
  const rows = list.slice(start, start + PAGE_SIZE);
  const active = rows.find((u) => u.id === selected) || rows[0];
  const open = !narrow || selected !== false;

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 800));
    observer.observe(guide.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (reveal.current) {
      const row = guide.current.querySelector(".ug-row[data-active=true]");
      const target = narrow && row ? row : guide.current;
      if (narrow || target.getBoundingClientRect().top < 65) target.scrollIntoView({ block: "start" });
      reveal.current = false;
    }
  }, [selected, page, itemId, three, narrow]);

  function reset(nextPage = 0) {
    setPage(nextPage);
    setSelected(null);
    reveal.current = true;
  }
  function filter(id) {
    setItemId(id);
    setQuery("");
    setThree(false);
    reset();
  }
  function choose(unit) {
    const collapse = narrow && active === unit && open;
    reveal.current = !collapse && narrow;
    setSelected(collapse ? false : unit.id);
  }

  const detail = active && open &&
    <UnitDetail key={active.id} unit={active} itemMeta={itemMeta} item={item} filter={filter} onPickItem={onPickItem} />;

  return (
    <section className="units-guide" ref={guide} aria-label="Unit Guide">
      <div className="ug-top">
        <GuideTitle item={item} triples={three} roster={roster} boards={view.boards} />
        <div className="ug-filters">
          {!item && roster.length > PAGE_SIZE && <label className="ug-search">
            <Search size={14} aria-hidden="true" />
            <input type="search" value={query} aria-label="Search Comp Units" placeholder="Find a Unit"
                   onChange={e => { setQuery(e.target.value); setPage(0); setSelected(null); }} />
          </label>}
          {triples.length > 0 && !item && <div className="ug-modes">
            <button type="button" aria-pressed={!three} onClick={() => filter("")}>All Units</button>
            <button type="button" aria-pressed={three} onClick={() => { setThree(true); setQuery(""); reset(); }}>3-Star Targets</button>
          </div>}
          {items.length > 0 && <div className="ug-find">
            <label>
              <Search size={15} />
              <select aria-label="Find an Item Holder" value={itemId} onChange={(e) => filter(e.target.value)}>
                <option value="">Find an Item Holder</option>
                {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
            {item && <button type="button" aria-label="Clear Item Filter" onClick={() => filter("")}><X size={16} /></button>}
          </div>}
        </div>
      </div>
      {!list.length ? <p className="ug-note">{query ? "No matching champions. Try a name, role or trait." : "Too few boards to report champion results."}</p> :
        <div className="ug-grid" data-inline={narrow}>
          <div>
            <div className="ug-roster" data-holders={!!item}>
              <div className="ug-labels ug-head">
                <span>Champion</span>
                <span>{item ? "Copies" : "On Board"}</span>
                <span>{item ? "Share" : three ? "3-Star Rate" : "Usual Stars"}</span>
                <span>{item ? "Avg. Place" : "Popular Items"}</span>
              </div>
              {rows.map((u, idx) => {
                const holder = item?.holders[start + idx];
                const current = active === u && open;
                return <Fragment key={u.id}>
                  <div className="ug-row" data-active={current} data-unit-id={u.id}>
                    <UnitPortrait unit={u} />
                    <div className="ug-row-content">
                      <button className="ug-select" type="button" aria-pressed={current}
                              onClick={() => choose(u)}>
                        <span className="ug-name">
                          <strong>{u.name}</strong>
                          {u.role && <small>{u.role}</small>}
                        </span>
                        {holder ? <>
                          <span>{count(holder.copies)}</span>
                          <span>{item.total ? pct(holder.copies / item.total) : "—"}</span>
                          <Result value={holder.avg} />
                        </> : <>
                          {u.carry ? <span className="ug-carry"><Crown size={13} /> Carry</span> :
                            <span className={u.rate >= 0.9 ? "ug-core" : ""}>{u.rate == null ? "—" : <Frequency rate={u.rate} />}</span>}
                          {three ? <Frequency rate={u.stars[3].pct} /> : <Stars level={u.tiers[0]?.[0]} />}
                        </>}
                        <ChevronRight className="ug-arrow" size={15} />
                      </button>
                      {!holder && <span className="ug-mini">{u.items.length ? u.items.slice(0, 3).map(it =>
                        <ItemButton key={it.id} itemId={it.id} src={it.icon} name={it.name} meta={it.meta} />
                      ) : "—"}</span>}
                    </div>
                  </div>
                  {current && narrow && detail}
                </Fragment>;
              })}
              <div className="ug-foot">
                <span>{item ? "Share uses all copies. Placement is for this holder with the item." :
                  three ? "Only reported 3-star results are shown." : "On Board is the share of this comp’s boards with the champion."}</span>
                {list.length > PAGE_SIZE && <div>
                  <span>{start + 1}–{start + rows.length} of {list.length}</span>
                  <button type="button" aria-label="Previous Units" disabled={page === 0} onClick={() => reset(page - 1)}><ChevronLeft size={16} /></button>
                  <button type="button" aria-label="Next Units" disabled={start + rows.length >= list.length} onClick={() => reset(page + 1)}><ChevronRight size={16} /></button>
                </div>}
              </div>
            </div>
            {item?.meta?.recipe?.length > 0 && <div className="ug-craft">
              <strong>Build {item.name}</strong>
              <div>{item.meta.recipe.map((part, i) => <Fragment key={i}>
                {i > 0 && <span>+</span>}
                <span><ItemIcon name={part.name} src={part.icon} size={25} meta={itemMeta[part.id]} />{part.name}</span>
              </Fragment>)}</div>
            </div>}
          </div>
          {!narrow && detail}
        </div>}
      {!!list.length && <p className="ug-note">Lower placement is better. Players who lasted longer had more chances to upgrade. Rare star levels may be omitted.</p>}
    </section>
  );
}
