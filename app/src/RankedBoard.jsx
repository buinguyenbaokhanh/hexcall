import React from "react";
import { Crown, FlipHorizontal2, Shield, Swords } from "lucide-react";
import { ChampionButton } from "./ChampionPeek.jsx";
import { ChampionIcon } from "./icons.jsx";
import { suggestFormation } from "./Positioning.jsx";
import { COST_COLORS } from "./table.jsx";
import "./ranked-board.css";

function Portrait({ unit, meta, location = "" }) {
  const name = meta?.name || unit.name || unit.id;
  return (
    <ChampionButton className="position-hex" unitId={unit.id} unit={unit} name={name}
        style={{ "--cost": COST_COLORS[meta?.cost] }}
        aria-label={`Inspect ${name}${unit.carry ? ", Carry" : ""}${location}`}>
      <span className="position-token" aria-hidden="true">
        <ChampionIcon name={name} src={meta?.icon || unit.icon} size={34} />
      </span>
      {unit.carry && <span className="position-crown"><Crown size={12} aria-hidden /></span>}
    </ChampionButton>
  );
}

export default function RankedBoard({ board = [], championMeta = {}, sampled, mirrored, onMirror }) {
  const { slots, missing, roleBased } = suggestFormation({
    lineup: { units: board.map(unit => unit.id) },
    carries: board.filter(unit => unit.carry),
    units: board,
  }, championMeta);
  const ready = board.length > 0 && !missing.length;
  const lineup = sampled ? "Ranked lineup" : "Suggested lineup";
  return (
    <section className="ranked-board" aria-label="Positioning">
      <div className="ranked-board-title">
        <div>
          <h3>Positioning</h3>
          {ready && <small>{lineup} · {roleBased ? "Role-based positions" : "Suggested hexes"}</small>}
        </div>
        {ready && <button type="button" className="position-mirror" aria-label="Mirror Board"
            aria-pressed={mirrored} onClick={onMirror}>
          <FlipHorizontal2 size={15} aria-hidden />Mirror
        </button>}
      </div>
      {ready ? <>
        <div className="position-side enemy"><Swords size={12} aria-hidden />Enemy Side</div>
        <div className="position-grid" data-names="false">
          {[0, 1, 2, 3].map(row => (
            <div className="position-row" key={row}>
              {Array.from({ length: 7 }, (_, col) => {
                const unit = slots[row * 7 + (mirrored ? 6 - col : col)];
                if (!unit) return <span className="position-hex empty" aria-hidden key={col} />;
                return <Portrait key={unit.id + unit.index} unit={board[unit.index]} meta={championMeta[unit.id]}
                  location={`, Row ${row + 1}, Column ${col + 1}`} />;
              })}
            </div>
          ))}
        </div>
        <div className="position-side"><Shield size={12} aria-hidden />Your Backline</div>
      </> : board.length ? <>
        <p>{lineup} · Some champions have no range or role data.</p>
        <div className="ranked-board-roster">
          {board.map((unit, i) => <Portrait key={i} unit={unit} meta={championMeta[unit.id]} />)}
        </div>
      </> : <p>No lineup is available for this comp.</p>}
    </section>
  );
}
