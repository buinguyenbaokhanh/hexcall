import React from "react";
import { Crown, Layers } from "lucide-react";
import { UnitPortrait } from "./UnitsPane.jsx";
import { levelPercent, unreportedBoards } from "./compEvidence.js";
import "./comp-context.css";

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

export function FinalLevels({ levels, total, view, championMeta }) {
  if (!levels?.length) return <p className="ug-note">No final levels reached the reporting threshold.</p>;
  const peak = Math.max(...levels.map((l) => l.pct));
  const omitted = unreportedBoards(levels, total);
  return <div className="cc-levels">
    <section className="cc-card">
      <h3><Layers size={17} />Final Levels</h3>
      {levels.length === 1 && levels[0].all ? (
        <p className="cc-only">Every sampled board finished at <strong>Level {levels[0].level}</strong> with an average placement of <strong>{levels[0].avg.toFixed(2)}</strong>.</p>
      ) : <>
      <div className="cc-level cc-label"><span>Level</span><span>Board Share</span><span>Avg. Place</span></div>
      {levels.map((l) => <div key={l.level} className="cc-level" data-peak={l.pct === peak}>
        <b>Lv. {l.level}</b>
        <span><i><i style={{ width: l.pct * 100 + "%" }} /></i>{levelPercent(l.pct, l.all)}</span>
        <strong>{l.avg.toFixed(2)}</strong>
      </div>)}
      </>}
      {omitted > 0 && <p>{omitted.toLocaleString()} of {total.toLocaleString()} boards {omitted === 1 ? "has" : "have"} no reported level. Levels with fewer than 12 boards are omitted.</p>}
      <p>These are finishing levels. Players who survive longer have more time to level up.</p>
    </section>
    {view && <SampleLineup view={view} championMeta={championMeta} />}
  </div>;
}

export { PivotMatchups as Matchups } from "./Pivots.jsx";
