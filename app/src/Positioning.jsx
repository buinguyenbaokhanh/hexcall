import { EntryHover } from "./Pairings.jsx";
import React, { useState } from "react";
import {
  ArrowRight, Coins, Columns3, Crosshair, Crown, FlipHorizontal2, Info, Layers3,
  MapPin, Music2, Rows3, Shield, Swords,
} from "lucide-react";
import { ChampionIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { COST_COLORS } from "./table.jsx";
import { useChampionPreview } from "./championPreview.js";
import { BoardCodeButton } from "./TeamCodeButton.jsx";
import { SONA } from "./unlocks.js";
import { INSTRUMENT_HEX, TALIYAH, questSlots, setupInfo } from "./unlockSetups.js";
import "./positioning.css";

// Stagger tanks across the middle, leave room behind them for short-range
// carries, and separate long-range units along the back edge.
const COLUMN_ORDER = [
  [4, 2, 5, 1, 3, 6, 0],
  [4, 2, 5, 1, 3, 6, 0],
  [5, 1, 3, 6, 0, 4, 2],
  [6, 0, 4, 2, 5, 1, 3],
];

// An incoming patch may have roles before it has measured attack ranges.
// Recommend a row directly. A role is never a substitute for a range stat.
function roleRow(meta) {
  const role = meta?.role_group || meta?.role?.split(" ").at(-1);
  switch (role) {
    case "Tank": return 0;
    case "Fighter":
    case "Assassin": return 1;
    case "Caster":
    case "Marksman": return 3;
    case "Specialist":
      if (meta.classes?.includes("Frontman")) return 0;
      if (meta.classes?.includes("Slayer")) return 1;
      return 3;
    default: return null;
  }
}

export function suggestFormation(view, catalogue, setup, mirrored) {
  const slots = Array(28).fill(null);
  const carryId = view?.carries?.[0]?.id;
  const ids = view?.lineup?.units || [];
  const units = ids.map((id, index) => {
    const meta = catalogue[id];
    const detail = view.units?.find((u) => u.id === id);
    const name = meta?.name || detail?.name || id;
    const range = Number.isInteger(meta?.attack_range) && meta.attack_range > 0 ? meta.attack_range : null;
    const stats = meta?.stats || {};
    const durability = (stats.Health || 0) * (1 + ((stats.Armor || 0) + (stats.MagicResist || 0)) / 200);
    return { id, index, name, icon: meta?.icon || detail?.icon, range,
      row: range ? Math.min(3, range - 1) : roleRow(meta),
      threeStarShare: detail?.stars?.[3]?.pct,
      carry: id === carryId && index === ids.indexOf(carryId), durability };
  });
  // Quest positions depend on roster order alone. Never filter out a member
  // before assigning the instrument neighbours or the solo frontline.
  const fixed = questSlots(setup, units, mirrored);
  if (fixed) return { slots: fixed, missing: [], quest: true };
  const missing = units.filter(u => u.row == null).map(u => u.name);
  if (missing.length) return { slots, missing };
  const hasFrontline = units.some((u) => !u.carry && u.row === 0);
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
    const row = unit.carry && unit.range === 1 && hasFrontline ? 1 : unit.row;
    if (!place(unit, row)) overflow.push({ unit, row });
  }
  for (const { unit, row } of overflow) {
    [0, 1, 2, 3].sort((a, b) => Math.abs(a - row) - Math.abs(b - row)).some((r) => place(unit, r));
  }
  return { slots, missing, roleBased: units.some(u => !u.range) };
}

// If even one unit lacks both signals, show the entire roster rather than
// drawing an incomplete team.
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
        <p className="position-intro">Some champions have no range or role data. Select a portrait to see available details.</p>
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

function BoardHex({ unit, row, column, cost, selected, onSelect, contributor }) {
  const { hover, dismiss } = useChampionPreview(unit.id, unit.name);
  const label = unit.name === "Nunu & Willump" ? "Nunu" : unit.name;
  const short = SHORT_NAMES[label];
  return (
    <button className="position-hex" type="button" style={{ "--cost": COST_COLORS[cost] }}
            data-lineup-index={unit.index} data-contributor={contributor}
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

function PositionDetail({ unit, meta = {}, traitMeta, row, column }) {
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
          <div><dt><Crosshair />Range</dt><dd>{unit.range
            ? `${unit.range} ${unit.range === 1 ? "Hex" : "Hexes"}`
            : <span aria-label="Range unavailable">—</span>}</dd></div>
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

export default function Positioning({ view, boardCode, compact, suggested, championMeta = {}, traitMeta = {}, highlightedTrait, setup }) {
  // An untouched board has no flip animation. Keep orientation and labels
  // when the player changes level, even when the roster is entirely new.
  const [mirrored, setMirrored] = useState(null);
  const [showNames, setShowNames] = useState(true);
  const [selected, setSelected] = useState(null);
  const { slots, roleBased, quest } = suggestFormation(view, championMeta, setup, mirrored);
  const questCore = setup === SONA
    ? view.lineup.units.filter(id => championMeta[id]?.traits?.includes("Collab")) : setupInfo(setup)?.core;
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
                    if (setup === TALIYAH && row * 7 + columnAt(col) === INSTRUMENT_HEX)
                      return <span className="position-hex instrument" key={col} role="img" aria-label="Beach Pop Instrument">
                        <Music2 size={20} aria-hidden />
                      </span>;
                    if (!unit) return <span className="position-hex empty" key={col} aria-hidden="true" />;
                    return <BoardHex key={`unit-${unit.index}`} unit={unit} cost={championMeta[unit.id]?.cost}
                                     contributor={highlightedTrait ? !!championMeta[unit.id]?.traits?.includes(highlightedTrait) : questCore?.includes(unit.id)}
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
            <span>{quest ? "Quest formation · Restore your usual positions after the fight."
              : roleBased ? `${suggested ? "Suggested" : "Ranked"} lineup · Role-based positions where range is unavailable.`
              : suggested ? "Suggested lineup and positions." : compact ? "Ranked lineup · Suggested positions." : "This lineup appeared together in a ranked game. Suggested positions use range and durability."}
              {!compact && slots.some((u) => u?.threeStarShare > 0.5) && " Gold stars mark champions that finished at 3★ more than half the time."}</span>
          </p>
          <BoardCodeButton code={boardCode} />
        </div>
      </> : <p className="position-intro">Positioning is available once this comp has a sampled lineup.</p>}
    </section>
  );
}
