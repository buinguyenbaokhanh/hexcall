import React, { useState } from "react";
import { CheckCircle2, CircleDashed, CircleSlash, ChevronDown } from "lucide-react";
import { ChampionIcon } from "./icons.jsx";
import { unlockRules, SERAPHINE } from "./unlocks.js";
import { pastDeadline, questCounters, unlockInfo } from "./boardAdvice.js";
import "./champion-unlocks.css";

const choices = [
  ["unlocked", "Unlocked", CheckCircle2],
  ["achievable", "Still Achievable", CircleDashed],
  ["missed", "Missed Unlock", CircleSlash],
];

// Only player inputs are stored. A deadline follows the selected
// stage, so correcting a stage immediately restores earlier options.
export function updateUnlock(game, id, state) {
  const unlocked = game.unlocked.filter(unit => unit !== id);
  const missed = game.missed.filter(unit => unit !== id);
  if (state === "unlocked") unlocked.push(id);
  if (state === "missed" && !pastDeadline(id, game)) missed.push(id);
  const counter = questCounters[id];
  if (counter && state !== "unlocked" && Number(game[counter.field]) === counter.goal)
    return { unlocked, missed, [counter.field]: "" };
  return { unlocked, missed };
}

function instruction(rule, game) {
  const { id, name, reason, requirement, hint } = rule;
  if (game.owned.includes(id)) return "Owned champions count as unlocked. Remove " + name + " from Owned to edit this status.";
  if (rule.state === "unlocked") return name + " can appear in your shop. Add to Owned only if you have a copy.";
  if (reason === "deadline") return "Seraphine needed 4 rerolls before the 2-4 carousel. Select Unlocked if you completed them.";
  if (reason === "conflict") return requirement + " Only one Akali form can unlock.";
  if (reason === "manual") return "Lineups requiring " + name + " are excluded. Select Still Achievable to reconsider them.";
  if (id === SERAPHINE) return Number(game.rerolls) ? requirement : "Reroll 4 times before the 2-4 carousel.";
  return requirement + " " + hint;
}

export default function ChampionUnlocks({ game, change, stats, championMeta, excludedCount }) {
  const [selected, select] = useState(null);
  const id = selected || (!game.stage && (game.missed[0] || game.unlocked[0])) || SERAPHINE;
  const rule = unlockInfo(id, game);
  const counter = questCounters[id];
  const fixed = game.owned.includes(id) || rule.reason === "conflict";
  const tracked = unlockRules.map(u => unlockInfo(u.id, game)).filter(u => u.id !== id &&
    (u.state === "missed" || game.unlocked.includes(u.id) || (questCounters[u.id] && game[questCounters[u.id].field])));
  return <section className="cu-editor" aria-label="Champion Unlocks">
    <div className="cu-heading">
      <h3>Champion Unlocks</h3>
      {excludedCount > 0 && <span role="status">{excludedCount} {excludedCount === 1 ? "lineup" : "lineups"} excluded</span>}
    </div>
    <div className="cu-fields">
      <label className="cu-select">
        <ChampionIcon src={championMeta[id]?.icon || stats.champion_icons?.[id]} name={rule.name} size={28} />
        <select aria-label="Quest Champion" value={id} onChange={e => select(e.target.value)}>
          {unlockRules.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden />
      </label>
      <div role="group" aria-label={rule.name + " Unlock Status"} className="cu-choices">
        {choices.map(([value, label, Icon]) => <button type="button" key={value}
          data-state={value} aria-pressed={rule.state === value}
          disabled={fixed || (value === "achievable" && pastDeadline(id, game))}
          onClick={() => { if (rule.state !== value) change(updateUnlock(game, id, value)); }}>
          <Icon size={15} aria-hidden />{label}
        </button>)}
      </div>
      {counter && !fixed && rule.state !== "missed" && !game.unlocked.includes(id) &&
        <label className="cu-counter">
          {counter.label}
          <input aria-label={counter.label} inputMode="numeric" placeholder="—" maxLength={2}
            value={game[counter.field]} onChange={e => {
              const value = e.target.value.replace(/\D/g, "");
              change({ [counter.field]: value && String(Math.min(counter.goal, Number(value))) });
            }} />
          <span>/ {counter.goal}</span>
        </label>}
    </div>
    <p aria-live="polite" aria-atomic="true">{instruction(rule, game)}</p>
    {!!tracked.length && <div className="cu-tracked">
      {tracked.map(u => <button type="button" key={u.id} data-state={u.state} onClick={() => select(u.id)}>
        {u.name} · {u.state === "missed" ? "Missed" : u.state === "unlocked" ? "Unlocked" :
          game[questCounters[u.id].field] + "/" + questCounters[u.id].goal}
      </button>)}
    </div>}
  </section>;
}
