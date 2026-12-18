import React, { createContext, useContext } from "react";
import { ChevronDown, LockKeyhole } from "lucide-react";
import "./build-unlocks.css";

// Only Advisor recommendations can change a match. Historical guides and
// ranked examples remain read-only references.
export const UnlockActions = createContext(null);

export default function BuildUnlocks({ rules, expanded = false }) {
  const update = useContext(UnlockActions);
  if (!rules.length) return null;
  const [first, ...rest] = rules;
  const actions = rule => update && rule.state === "achievable" && (
    <span className="bu-actions">
      <button type="button" aria-label={"Mark " + rule.name + " Unlocked"}
        onClick={() => update(rule.id, "unlocked")}>Mark Unlocked</button>
      <button type="button" aria-label={"Mark " + rule.name + " Missed"}
        onClick={() => update(rule.id, "missed")}>Missed Unlock</button>
    </span>
  );
  return <details className="build-unlocks" key={rules.map(r => r.id).join(",")} open={expanded}>
    <summary>
      <LockKeyhole size={14} aria-hidden />
      <span><strong>{!first.blocked && !first.expired && "Unlock "}{first.name}</strong> · {first.requirement}</span>
      {!!rest.length && <b>+{rest.length}</b>}
      <ChevronDown size={15} aria-hidden />
    </summary>
    <div>
      <p>{first.hint}{actions(first)}</p>
      {rest.map(rule => <p key={rule.id}>
        <strong>{rule.name}</strong> · {rule.requirement}
        <span>{rule.hint}</span>
        {actions(rule)}
      </p>)}
    </div>
  </details>;
}
