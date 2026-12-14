import { EntryHover } from "./Pairings.jsx";
import React, { useState } from "react";
import {
  ArrowRight, Coins, Columns3, Crosshair, Crown, FlipHorizontal2, Info, Layers3,
  MapPin, Rows3, Shield, Swords,
} from "lucide-react";
import { ChampionIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { COST_COLORS } from "./table.jsx";
import { useChampionPreview } from "./championPreview.js";
import { BoardCodeButton } from "./TeamCodeButton.jsx";
import "./positioning.css";

// Stagger tanks across the middle, leave room behind them for short-range
// carries, and separate long-range units along the back edge.
const COLUMN_ORDER = [
  [4, 2, 5, 1, 3, 6, 0],
  [4, 2, 5, 1, 3, 6, 0],
  [5, 1, 3, 6, 0, 4, 2],
  [6, 0, 4, 2, 5, 1, 3],
];

function suggestFormation(view, catalogue) {
  const slots = Array(28).fill(null);
  const missing = [];
  const carryId = view?.carries?.[0]?.id;
  const ids = view?.lineup?.units || [];
  const units = [];
  ids.forEach((id, index) => {
    const meta = catalogue[id];
    const detail = view.units?.find((u) => u.id === id);
    const name = meta?.name || detail?.name || id;
    if (!Number.isInteger(meta?.attack_range) || meta.attack_range < 1) {
      missing.push(name);
      return;
    }
    const stats = meta.stats || {};
    const durability = (stats.Health || 0) * (1 + ((stats.Armor || 0) + (stats.MagicResist || 0)) / 200);
    units.push({ id, index, name, icon: meta.icon || detail?.icon, range: meta.attack_range,
      threeStarShare: detail?.stars?.[3]?.pct,
      carry: id === carryId && index === ids.indexOf(carryId), durability });
  });
  const hasFrontline = units.some((u) => !u.carry && u.range === 1);
  // Reserve each unit's ideal row before filling any overflow into nearby rows.
  const ordered = units.sort((a, b) => Number(b.carry) - Number(a.carry) || b.durability - a.durability);
  const overflow = [];
  function place(unit, row) {
    const column = COLUMN_ORDER[row].find((col) => !slots[row * 7 + col]);
    if (column === undefined) return false;
    slots[row * 7 + column] = unit;
    return true;
  }
  for (const unit of ordered) {
    const row = unit.carry && unit.range === 1 && hasFrontline ? 1 : Math.min(3, unit.range - 1);
    if (!place(unit, row)) overflow.push({ unit, row });
  }
  for (const { unit, row } of overflow) {
    [0, 1, 2, 3].sort((a, b) => Math.abs(a - row) - Math.abs(b - row)).some((r) => place(unit, r));
  }
  return { slots, missing };
}

// Match history gives us a real final lineup, even on sets where we lack
// the attack ranges needed for a suggested formation. Don't invent hexes.
function SampleLineup({ view, championMeta, boardCode }) {
  const carry = view.carries?.[0]?.id;
  const ordered = [...view.lineup.units].sort((a, b) =>
    Number(b === carry) - Number(a === carry) || (championMeta[b]?.cost || 0) - (championMeta[a]?.cost || 0));
  return (
    <section className="position-guide sampled-lineup" aria-label="Sample Lineup">
      <div className="position-header">
        <h4 className="section-title">Level {view.lineup.level} Lineup</h4>
        {carry && ordered.includes(carry) && <span><Crown size={14} /> Carry</span>}
      </div>
      <ul>
        {ordered.map((id, index) => {
          const meta = championMeta[id];
          const unit = view.units?.find((u) => u.id === id);
          const name = meta?.name || unit?.name || id;
          return <li key={index} style={{ "--cost": COST_COLORS[meta?.cost] || "var(--faint)" }}>
            <div className="sample-portrait flex">
              <ChampionButton unitId={id} name={name}>
                <ChampionIcon src={meta?.icon || unit?.icon} name={name} size={48} className="!w-full !h-full !rounded-[7px]" />
              </ChampionButton>
              {id === carry && <Crown className="pointer-events-none" size={16} aria-label="Carry" />}
            </div>
            <span title={name}>{name}</span>
            {meta?.cost > 0 && <small>{meta.cost} Gold</small>}
          </li>;
        })}
      </ul>
      <div className="position-footer">
        <p className="position-intro">Attack ranges are unavailable for this lineup. Select a portrait to see the champion’s class and stats.</p>
        <BoardCodeButton code={boardCode} />
      </div>
    </section>
  );
}

// Keep the full name in the accessible label, hover card and selected panel.
const SHORT_NAMES = {
  "Renata Glasc": "Renata", "Baron Nashor": "Baron",
  "Twisted Fate": "TF", "Miss Fortune": "MF", Mordekaiser: "Morde",
};

function BoardHex({ unit, row, column, cost, selected, onSelect }) {
  const { hover, dismiss } = useChampionPreview(unit.id, unit.name);
  const label = unit.name === "Nunu & Willump" ? "Nunu" : unit.name;
  const short = SHORT_NAMES[label];
  return (
    <button className="position-hex" type="button" style={{ "--cost": COST_COLORS[cost] }}
            aria-pressed={selected}
            aria-label={`${unit.name}${unit.carry ? ", Carry" : ""}, Row ${row}, Column ${column}`}
            {...hover} onClick={() => { dismiss?.(); onSelect({ id: unit.id, index: unit.index }); }}>
      <span className="position-token" aria-hidden="true">
        <ChampionIcon src={unit.icon} name={unit.name} size={72} />
        <span className="hex-name" data-long={label.length > 8 || undefined}>
          {short ? <><span>{label}</span><span>{short}</span></> : label}
        </span>
      </span>
      {unit.threeStarShare > 0.5
        ? <span className="position-stars" aria-hidden="true">★★★</span>
        : unit.carry && <span className="position-crown"><Crown size={14} aria-hidden="true" /></span>}
    </button>
  );
}

function placementTip({ name, range }, row, column) {
  if (row === 1) return `Put ${name} up front to draw enemy attacks away from your backline.`;
  if (range === 1) return `Let the frontline take the first hits before ${name} moves into melee range.`;
  if (row < 4) return `Keep ${name} behind your tanks but close enough to reach the enemy frontline.`;
  if (column === 1 || column === 7) return `Keep ${name} in the corner, protected by your frontline.`;
  return `Space ${name} away from nearby allies to limit damage from area attacks.`;
}

function PositionDetail({ unit, meta, traitMeta, row, column }) {
  const { button } = useChampionPreview(unit.id, unit.name);
  const classes = meta.classes;
  const traits = classes?.length ? classes : meta.traits || [];
  return (
    <div className="position-detail">
      <div className="position-summary" aria-live="polite" aria-atomic="true">
        <div className="position-unit">
          <ChampionButton key={unit.id} unitId={unit.id} name={unit.name} className="position-portrait"
                          style={{ "--cost": COST_COLORS[meta.cost] }}>
            <ChampionIcon src={unit.icon} name={unit.name} size={52} />
          </ChampionButton>
          <div>
            <div className="position-name">
              <strong>{unit.name}</strong>
              {unit.carry && <span><Crown size={13} aria-hidden="true" />Carry</span>}
            </div>
            <div className="position-role">
              {meta.role || meta.role_group}
              {!!meta.cost && <span><Coins size={13} aria-hidden="true" />{meta.cost} Gold</span>}
            </div>
          </div>
        </div>

        <div className="position-traits">
          {traits.length > 0 && <span className="position-class">
            {classes?.length ? (classes.length > 1 ? "Classes" : "Class") : "Traits"}
          </span>}
          {traits.map((t) => <EntryHover className="position-tag" key={t} kind="traits" name={t} tabIndex={0}>
            {traitMeta[t]?.icon && <img alt="" src={traitMeta[t].icon} onError={(e) => { e.currentTarget.hidden = true; }} />}
            {t}
          </EntryHover>)}
          {unit.threeStarShare > 0.5 && <span className="position-usual">
            <span role="img" aria-label="Three Stars">★★★</span> {(unit.threeStarShare * 100).toFixed(1)}% of Copies
          </span>}
        </div>

        <dl className="position-coordinates">
          <div><dt><Rows3 />Row</dt><dd>{row}</dd></div>
          <div><dt><Columns3 />Column</dt><dd key={column}>{column}</dd></div>
          <div><dt><Crosshair />Range</dt><dd>{unit.range} {unit.range === 1 ? "Hex" : "Hexes"}</dd></div>
        </dl>
        <div className="position-advice">
          <h5><MapPin size={15} aria-hidden="true" />{row === 1 ? "Frontline" : row === 4 ? "Backline" : "Midline"}</h5>
          <p>{placementTip(unit, row, column)}</p>
        </div>
      </div>
      <button className="position-stats" type="button" aria-label="View Champion Stats" aria-haspopup="dialog" onClick={button?.onClick}>
        <span><span>View Champion </span>Stats</span><ArrowRight size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function Positioning({ view, boardCode, compact, suggested, championMeta = {}, traitMeta = {} }) {
  // An untouched board has no flip animation. Keep orientation and labels
  // when the player changes level, even when the roster is entirely new.
  const [mirrored, setMirrored] = useState(null);
  const [showNames, setShowNames] = useState(true);
  const [selected, setSelected] = useState(null);
  const { slots, missing } = suggestFormation(view, championMeta);
  const active = slots.find(u => u && u.id === selected?.id && u.index === selected?.index)
    || slots.find(u => u && u.id === selected?.id) || slots.find(u => u?.carry) || slots.find(Boolean);
  if (!active && view?.lineup?.units?.length) {
    return <SampleLineup view={view} championMeta={championMeta} boardCode={boardCode} />;
  }
  const cell = active ? slots.indexOf(active) : -1;
  const columnAt = (col) => mirrored ? 6 - col : col;
  return (
    <section className="position-guide" aria-label="Recommended Positioning">
      <div className="position-header">
        <h4 className="section-title">{compact ? "Positioning" : "Recommended Positioning"}</h4>
        {view?.lineup?.level && <span className="position-level"><Layers3 size={14} aria-hidden="true" />Level {view.lineup.level}</span>}
        {active && <button type="button" className="position-toggle" role="switch"
                           aria-checked={showNames} onClick={() => setShowNames(!showNames)}>
          Show Names <span aria-hidden="true" />
        </button>}
        {active && <button type="button" className="position-mirror" aria-label="Mirror Board"
                           onClick={() => setMirrored(!mirrored)} aria-pressed={!!mirrored}>
          <FlipHorizontal2 size={16} aria-hidden="true" /> <span>Mirror<span> Board</span></span>
        </button>}
      </div>
      {active ? <>
        <div className="position-layout">
          <div className="position-field">
            <div className="position-side enemy"><Swords size={14} aria-hidden="true" />Enemy Side</div>
            <div className="position-grid" data-names={showNames} data-mirrored={mirrored}>
              {[0, 1, 2, 3].map((row) => (
                <div className="position-row" key={row}>
                  {Array.from({ length: 7 }, (_, col) => {
                    const unit = slots[row * 7 + columnAt(col)];
                    if (!unit) return <span className="position-hex empty" key={col} aria-hidden="true" />;
                    return <BoardHex key={`unit-${unit.index}`} unit={unit} cost={championMeta[unit.id]?.cost}
                                     row={row + 1} column={col + 1} selected={unit === active} onSelect={setSelected} />;
                  })}
                </div>
              ))}
            </div>
            <div className="position-side"><Shield size={14} aria-hidden="true" />Your Backline</div>
          </div>
          <PositionDetail unit={active} meta={championMeta[active.id]} traitMeta={traitMeta}
                          row={Math.floor(cell / 7) + 1} column={columnAt(cell % 7) + 1} />
        </div>
        <div className="position-footer">
          <p className="position-intro">
            <Info size={13} aria-hidden="true" />
            <span>{suggested ? "Suggested lineup and positions." : compact ? "Ranked lineup · Suggested positions." : "This lineup appeared together in a ranked game. Suggested positions use range and durability."}
              {!compact && slots.some((u) => u?.threeStarShare > 0.5) && " Gold stars mark champions that finished at 3★ more than half the time."}
              {missing.length > 0 && ` Missing range data for ${missing.join(", ")}.`}</span>
          </p>
          {!missing.length && <BoardCodeButton code={boardCode} />}
        </div>
      </> : <p className="position-intro">Positioning is available once this comp has a sampled lineup and champion attack ranges.</p>}
    </section>
  );
}
