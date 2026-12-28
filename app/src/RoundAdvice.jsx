import React from "react";
import { ArrowUpRight, Crosshair, Footprints, TrendingUp } from "lucide-react";
import { roundPlan } from "./roundPlan.js";
import "./round-advice.css";

export default function RoundAdvice({ onOpenComp, ...context }) {
  const result = roundPlan(context);
  if (!result) return null;
  const { play, next, upgrade } = result;
  const { game, championMeta } = context;
  const destination = context.available.find(r => r.comp.name === upgrade.title)?.comp;
  return <section className="round-advice" aria-label="Round Plan" aria-live="polite">
    <div>
      <h3><Crosshair size={15} /> Play Now</h3>
      <strong>{play.title}</strong>
      <p>{play.detail}</p>
      <div className="round-units">{play.units.map(id => <span key={id}>
        {championMeta[id]?.name || context.stats?.champion_names?.[id] || id}
        {game.stars?.[id] && " " + game.stars[id] + "★"}
      </span>)}</div>
    </div>
    <div>
      <h3><Footprints size={15} /> Next Move</h3>
      <strong>{next}</strong>
    </div>
    <div>
      <h3><TrendingUp size={15} /> Late-game Upgrade</h3>
      {destination ? <button type="button" onClick={() => onOpenComp(destination)}
        aria-label={"Inspect upgrade " + upgrade.title}>{upgrade.title} <ArrowUpRight size={15} /></button>
        : <strong>{upgrade.title}</strong>}
      <p>{upgrade.detail}</p>
    </div>
  </section>;
}
