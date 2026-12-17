import React, { useEffect, useState } from "react";
import { ChevronUp } from "lucide-react";
import { EntryHover } from "./Pairings.jsx";
import { modalTrait } from "./compEvidence.js";
import { sharedTraits } from "./lineupTraits.js";
import "./lineup-traits.css";

function moveBetweenTraits(event) {
  if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll(".lineup-trait")];
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  event.preventDefault();
  buttons[(index + (event.key === "ArrowLeft" ? -1 : 1) + buttons.length) % buttons.length].focus();
}

function Contributors({ name, names, description, onInspect, sample }) {
  const total = sample?.boards ?? sample?.n;
  const trait = sample?.traits?.find(t => (t.display || t.name) === name);
  const modal = modalTrait(trait, total);
  // The preview owns the highlight so Escape, scrolling and outside taps
  // clear it at the same time as the tooltip.
  useEffect(() => {
    if (!onInspect) return;
    onInspect(name);
    return () => onInspect(null);
  }, [name, onInspect]);
  return <>
    <span className="lineup-members">
      <b>On This Board · {names.length}</b>{names.join(" · ")}
      <small>{name === "K/DA" ? "This counts champions. K/DA unlocks songs from their combined stars, including Sona if you choose K/DA." :
        "Champion count before emblems or bonuses."}</small>
      {modal?.n > 0 && total >= modal.n && <span className="lineup-common">
        <b>This Comp</b> · {modal.units}{name === "K/DA" && "★"} {name} was most common
        <small>{modal.n.toLocaleString()} of {total.toLocaleString()} final boards ({(modal.pct * 100).toFixed(1)}%)</small>
      </span>}
    </span>
    {description && <span className="pair-effect">{description}</span>}
  </>;
}

export default function LineupTraits({ ids, sample, championMeta = {}, traitMeta = {}, mainTrait, limit, label, onInspect, includeHeartsteel }) {
  const [expanded, setExpanded] = useState(false);
  const shared = sharedTraits(ids, championMeta, mainTrait, includeHeartsteel);
  if (!shared.length) return null;
  // A list row has room for a fourth name in place of a solitary “+1”.
  const more = limit && shared.length > limit && !(limit === 3 && shared.length === 4);
  const visible = more && !expanded ? shared.slice(0, limit) : shared;
  const badges = visible.map(({ name, names, main }, index) => {
    const meta = traitMeta[name];
    return <EntryHover key={name} as="button" type="button" className="lineup-trait" data-main={main}
        name={name} meta={meta} kind="traits" tabIndex={index === 0 ? 0 : -1}
        aria-label={names.length + " " + name + (names.length === 1 ? " Champion" : " Champions")}
        detail={<Contributors sample={sample} name={name} names={names} description={meta?.description} onInspect={onInspect} />}>
      <span className="trait-mark" aria-hidden="true">
        {name[0]}
        {meta?.icon && <img key={meta.icon} src={meta.icon} loading="lazy" alt=""
          onError={e => { e.currentTarget.hidden = true; }} />}
      </span>
      <b className="trait-count">{names.length}</b>
      <span className="trait-label">{name}</span>
    </EntryHover>;
  });
  return <div className="lineup-traits" role="group" aria-label={label || "Shared Traits"}
      aria-description="Champion counts before emblems or bonuses. Use left and right arrows to inspect traits."
      onKeyDown={moveBetweenTraits}>
    {more ? <>
      {badges.slice(0, -1)}
      <span className="lineup-tail">
        {badges.at(-1)}
        <button type="button" className="lineup-more" aria-expanded={expanded}
            aria-label={expanded ? "Show Fewer Traits" : "Show " + (shared.length - limit) + " More Traits"}
            onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronUp size={16} aria-hidden /> : "+" + (shared.length - limit)}
        </button>
      </span>
    </> : badges}
  </div>;
}
