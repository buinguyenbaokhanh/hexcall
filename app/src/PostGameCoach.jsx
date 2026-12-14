import React, { useMemo } from "react";
import { ArrowUpRight, Check, ChevronRight, CircleCheck, GitFork, Minus, Pencil, Target } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { flagLabels, habits, ordinal, reviewMatch } from "./reviewCoach.js";
import "./post-game.css";

export function Practice({ run, end }) {
  const { entries, done } = run;
  const complete = entries.length === 3;
  return <section className="journal-panel pg-practice" aria-label="Practice Goal">
    <div className="pg-line">
      <strong>{complete ? <CircleCheck size={16} aria-hidden /> : <Target size={16} aria-hidden />}
        {complete ? "Practice Complete" : "Three-Game Practice"}</strong>
      <button type="button" onClick={end}>{complete ? "Finish" : "End Practice"}</button>
    </div>
    <h3>{run.title}</h3>
    <div className="pg-progress" role="group" aria-label="Practice Progress">
      {[0, 1, 2].map(i => {
        const g = entries[i];
        return <div key={i} data-done={g?.check.done} aria-current={i === entries.length ? "step" : undefined}>
          {g ? <>{g.check.done ? <Check size={13} aria-hidden /> : <Minus size={13} aria-hidden />}
            {g.check.done ? "Yes" : "No"} · {ordinal(g.place)}</> : "Game " + (i + 1)}
        </div>;
      })}
    </div>
    <p role="status">{complete ? "You followed through in " + done + " of 3 games. " +
      (done === 3 ? "Keep this habit and try another focus." : "Try the same focus again, or choose a new one.")
      : entries.length ? "Followed through in " + done + " of " + entries.length + (entries.length === 1 ? " check-in." : " check-ins.")
      : "Check in when you log your next game. Skipped answers don’t count."}</p>
  </section>;
}

export function PracticeCheck({ run, value, onChange }) {
  return <div className="pg-check" role="group" aria-label="Practice Check-In">
    <strong>{run.question}</strong>
    <div className="pg-line">
      {[true, false].map(v => <button type="button" key={String(v)} data-choice={v}
        aria-pressed={v === value} onClick={() => onChange(v === value ? undefined : v)}>
        {v === value && <Check size={14} />}{v ? "Yes" : "No"}
      </button>)}
      <small>Optional</small>
    </div>
  </div>;
}

function Backup({ route, stats, itemMeta, onOpenComp, fromLog }) {
  const { comp, matched, moves } = route;
  const first = moves.find(m => m.to);
  const recipient = id => stats.champion_names?.[id] || comp.board?.find(u => u.id === id)?.name || "a teammate";
  return <div className="pg-backup">
    <button type="button" aria-label={"Open Backup " + comp.name} aria-haspopup="dialog"
      onClick={() => onOpenComp({ ...comp, initialItem: first.id, initialHolder: first.to.id })}>
      <GitFork size={16} /><span>Backup · {comp.name}</span><ArrowUpRight size={15} />
    </button>
    <small>{fromLog ? matched + " of " + moves.length + " logged " + (moves.length === 1 ? "item fits" : "items fit")
      : "Example with a common carry item"}</small>
    {moves.map(({ id, to, kind }, i) => {
      const name = itemMeta[id]?.name || stats.item_names?.[id] || "Unknown Item";
      return <div key={i}>
        <ItemIcon itemId={id} name={name} src={itemMeta[id]?.icon || stats.item_icons?.[id]} meta={itemMeta[id]} size={22} />
        <span>{name}</span><ChevronRight size={13} />
        {to ? <b>{recipient(to.id)}</b> : <em>{kind === "full" ? "No open slot" : "No reported holder"}</em>}
      </div>;
    })}
  </div>;
}

export default function PostGameCoach({ game, games, comps, stats, championMeta, itemMeta, run, start,
  onOpenComp, edit, latest }) {
  const review = useMemo(() => reviewMatch({ game, games, comps, stats, championMeta, itemMeta }),
    [game, games, comps, stats, championMeta, itemMeta]);
  const { kind, history, title, evidence, action, route, pairing, pane, carry, unit, level, gold, stars, flags, items } = review;
  const comp = comps.get(game.sig);
  const third = itemMeta[review.third];
  const differentPatch = game.patch && stats.patch && game.patch !== stats.patch;
  const hasSample = comp?.avg != null;
  const logged = habits[game.check?.kind];
  const step = run?.entries.indexOf(game) ?? -1;
  const guide = pairing ? "Check Item Holders" : pane === "levels" ? "See Final Levels" : "Open Build Guide";
  const recorded = [level && "Level " + level, gold != null && gold + " Gold", stars && stars + "★ " + unit,
    ...flags.map(id => flagLabels[id])].filter(Boolean);
  return <section className="journal-panel pg-coach" aria-label="Post-Game Coaching">
    <div className="pg-line pg-kicker">
      <strong><Target size={16} aria-hidden />Post-Game Coaching</strong>
      {games[0] === game ? <small>Latest Match</small> :
        <button type="button" onClick={latest}>Back to Latest</button>}
    </div>
    <div className="pg-result" key={game.at}>
      {comp?.icon && <ChampionIcon unitId={carry} src={comp.icon} name={unit} size={42} />}
      <div>
        <h2>{comp?.name || game.name}</h2>
        <p>{hasSample ? <>Ranked Avg. <b>{comp.avg}</b> · {comp.n.toLocaleString("en")} Boards</> : "No Ranked Sample"}</p>
      </div>
      <strong data-top={game.place <= 4}>{ordinal(game.place)}</strong>
    </div>
    {differentPatch && <p>Logged on patch {game.patch}. {hasSample && "Ranked data is from patch " + stats.patch + "."}</p>}
    {(recorded.length > 0 || items.length > 0) && <div className="pg-facts">
      {recorded.map(label => <span key={label}>{label}</span>)}
      {items.map((id, i) => {
        const name = itemMeta[id]?.name || stats.item_names?.[id] || "Unknown Item";
        return <span key={i}><ItemIcon itemId={id} name={name} src={itemMeta[id]?.icon || stats.item_icons?.[id]} meta={itemMeta[id]} size={20} />{name}</span>;
      })}
    </div>}
    {history.same.length > 1 && <p className="pg-record">
      Your last {history.same.length} on this comp{games[0] !== game && " through this game"} · <b>{history.average.toFixed(2)}</b> Avg. · <b>{history.top}/{history.same.length}</b> Top 4
    </p>}
    <div className="pg-next">
      <div className="pg-copy" key={game.at + kind}>
        <h3>{title}</h3>
        <p>{evidence}</p>
        <p className="pg-action">{action}</p>
      </div>
      {third && <div className="pg-facts pg-recipe">
        {third.recipe.map((part, i) => <React.Fragment key={i}>
          {i === 1 && <b>+</b>}
          <span><ItemIcon itemId={part.id} name={part.name} src={part.icon} size={20} meta={itemMeta[part.id]} />{part.name}</span>
        </React.Fragment>)}
        <b>=</b>
        <span><ItemIcon itemId={review.third} name={third.name} src={third.icon} size={20} meta={third} />{third.name}</span>
      </div>}
      {route && <Backup {...{ route, stats, itemMeta, onOpenComp }} fromLog={!!items.length} />}
    </div>
    {logged && <p className="pg-record pg-response">
      <span data-done={game.check.done}>{game.check.done ? <Check size={14} aria-hidden /> : <Minus size={14} aria-hidden />}
        {game.check.done ? "Yes" : "No"}</span>
      <span>{step >= 0 ? "Check-In " + (step + 1) + " of 3" : "Practice"} · {logged.title}</span>
    </p>}
    <div className="pg-links">
      {!run && <button type="button" className="pg-primary" onClick={() => start(kind)}>
        <Target size={15} />Practice This</button>}
      {hasSample && <button type="button" aria-haspopup="dialog" onClick={() => onOpenComp({
        sig: game.sig, name: comp.name, initialPane: pane, initialItem: pairing?.id,
        initialHolder: pairing && carry, initialLevel: pane === "quick" && level >= 4 && level <= 10 ? level : undefined,
      })}>{guide}<ArrowUpRight size={14} /></button>}
      <button type="button" onClick={() => edit(game, true)}><Pencil size={14} />Edit Match Details</button>
    </div>
  </section>;
}
