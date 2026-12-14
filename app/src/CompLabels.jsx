import React from "react";
import { ChevronsUp, Repeat2 } from "lucide-react";

export function CompName({ comp, name = comp.name }) {
  const trait = comp.main_trait?.name;
  const carry = comp.board?.find((unit) => unit.carry)?.name;
  // Match the published fields so multi-word names stay intact. Keep custom
  // titles and any disambiguating suffix added by the publisher verbatim.
  const base = `${trait} ${carry}`;
  if (!name || !trait || !carry || (name !== base && !name.startsWith(base + " ("))) return name;
  return <><span className="comp-trait">{trait}</span>{" "}<span className="comp-carry">{carry}</span>{name.slice(base.length)}</>;
}

export function Playstyle({ label }) {
  if (!label) return null;
  const reroll = label === "Reroll";
  const Icon = reroll ? Repeat2 : ChevronsUp;
  return <span className="comp-playstyle" data-style={label}
               title={reroll ? "Based on frequent three-star upgrades" : "Most common finishing level"}>
    <Icon size={15} strokeWidth={2.3} aria-hidden />{label}
  </span>;
}
