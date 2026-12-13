import React from "react";
import { ArrowUpRight, Crown, Layers, Swords } from "lucide-react";
import { UnitPortrait } from "./UnitsPane.jsx";
import { ItemIcon } from "./icons.jsx";
import { num, pct } from "./table.jsx";
import { unitGuide } from "./unitGuide.js";
import "./comp-context.css";

// Count the components in every copy of the published top items. Keep both
// components for recipes like Blue Buff that use the same part twice.
function popularParts(items, itemMeta) {
  const parts = new Map();
  for (const item of items || []) {
    for (const part of itemMeta[item.id]?.recipe || []) {
      const entry = parts.get(part.id) || { ...part, n: 0 };
      entry.n += item.n;
      parts.set(part.id, entry);
    }
  }
  return [...parts.values()].sort((a, b) => b.n - a.n).slice(0, 5);
}

export function QuickPicks({ view, championMeta, itemMeta = {} }) {
  const { roster } = unitGuide(view, championMeta, itemMeta);
  const carry = roster.find((u) => u.carry);
  const partners = roster.filter((u) => !u.carry).slice(0, 4);
  const parts = popularParts(view.top_items, itemMeta);
  const groups = [
    { title: "Frequent Partners", entries: partners, unit: true },
    { title: "Popular Components", entries: parts },
    { title: (carry?.name || "Carry") + " Item Options", entries: carry?.items.slice(0, 3) },
  ].filter((group) => group.entries?.length);
  if (!groups.length) return null;
  return <div className="quick-picks">
    {groups.map((group) => <section key={group.title}>
      <h4>{group.title}</h4>
      <div>{group.entries.map((entry) => group.unit
        ? <UnitPortrait key={entry.id} unit={entry} size={31} />
        : <ItemIcon key={entry.id} src={entry.icon} name={entry.name} size={29} meta={itemMeta[entry.id]} />)}
      </div>
    </section>)}
  </div>;
}

function SampleLineup({ view, championMeta }) {
  const ids = view?.lineup?.units;
  if (!ids?.length) return null;
  const carry = view.carries?.[0]?.id;
  const sorted = [...ids].sort((a, b) => Number(b === carry) - Number(a === carry));
  return <section className="cc-card">
    <h3>Level {view.lineup.level} Example</h3>
    <div className="cc-lineup">
      {sorted.map((id, i) => {
        const u = { id, ...view.units?.find((u) => u.id === id), ...championMeta?.[id] };
        return <div key={i}>
          <UnitPortrait unit={u} size={43} />
          <span>{id === carry && <Crown size={11} aria-label="Carry" />}{u.name || id}</span>
        </div>;
      })}
    </div>
  </section>;
}

export function FinalLevels({ levels, view, championMeta }) {
  if (!levels?.length) return <p className="ug-note">No final levels reached the reporting threshold.</p>;
  const peak = Math.max(...levels.map((l) => l.pct));
  return <div className="cc-levels">
    <section className="cc-card">
      <h3><Layers size={17} />Final Levels</h3>
      {levels.length === 1 && peak === 1 ? (
        <p className="cc-only">Every sampled board finished at <strong>Level {levels[0].level}</strong> with an average placement of <strong>{levels[0].avg.toFixed(2)}</strong>.</p>
      ) : <>
      <div className="cc-level cc-label"><span>Level</span><span>Board Share</span><span>Avg. Place</span></div>
      {levels.map((l) => <div key={l.level} className="cc-level" data-peak={l.pct === peak}>
        <b>Lv. {l.level}</b>
        <span><i><i style={{ width: pct(l.pct) }} /></i>{pct(l.pct)}</span>
        <strong>{l.avg.toFixed(2)}</strong>
      </div>)}
      </>}
      <p>Final boards only. Players who survive longer have more time to level up.</p>
    </section>
    {view && <SampleLineup view={view} championMeta={championMeta} />}
  </div>;
}

export function Matchups({ counters, comp, stats, championMeta, onOpenComp }) {
  const ids = new Set(comp.board?.map((u) => u.id));
  return <section className="cc-matchups">
    <h3><Swords size={18} /> Head-to-Head</h3>
    <p>How often {comp.name} placed above each opponent in the same lobby. The toughest reported matchups come first.</p>
    <div className="cc-pairs">
      {counters.map((row) => {
        const other = stats.comps[row.comp];
        if (!other) return null;
        const name = stats.comp_names?.[row.comp] || row.comp;
        const common = (other.board || []).filter((u) => ids.has(u.id));
        return <div key={row.comp} className="cc-card">
          <div className="cc-versus">
            <button type="button" onClick={() => onOpenComp({ ...other, sig: row.comp, name })}>
              {name} <ArrowUpRight size={15} />
            </button>
            <strong data-good={row.win_rate >= 0.5}>{pct(row.win_rate)} <small>Ahead</small></strong>
          </div>
          {!!other.board?.length && <div className="cc-opponent">
            {other.board.map((u, i) =>
              <UnitPortrait key={i} size={32} unit={{ ...u, ...championMeta?.[u.id] }} />)}
          </div>}
          <p>{num(row.games)} comparisons{common.length > 0 && <> · Shared units include {common.slice(0, 3).map((u) => u.name).join(", ")}</>}</p>
        </div>;
      })}
    </div>
  </section>;
}
