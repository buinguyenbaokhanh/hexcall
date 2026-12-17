import React from "react";
import { ChevronDown, LockKeyhole } from "lucide-react";
import "./build-unlocks.css";

// This is a reference, not a tracker. The player's shop and quest progress
// are unavailable, so leave the condition visible even at the required level.
export default function BuildUnlocks({ rules, expanded = false }) {
  if (!rules.length) return null;
  const [first, ...rest] = rules;
  return <details className="build-unlocks" key={rules.map(r => r.id).join(",")} open={expanded}>
    <summary>
      <LockKeyhole size={14} aria-hidden />
      <span><strong>{!first.blocked && !first.expired && "Unlock "}{first.name}</strong> · {first.requirement}</span>
      {!!rest.length && <b>+{rest.length}</b>}
      <ChevronDown size={15} aria-hidden />
    </summary>
    <div>
      <p>{first.hint}</p>
      {rest.map(rule => <p key={rule.id}>
        <strong>{rule.name}</strong> · {rule.requirement}
        <span>{rule.hint}</span>
      </p>)}
    </div>
  </details>;
}
