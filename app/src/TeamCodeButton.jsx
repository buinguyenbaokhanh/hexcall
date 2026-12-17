import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import Dialog from "./Dialog.jsx";
import { compLink } from "./Navigation.jsx";
import ActionButton from "./ActionButton.jsx";

function CopyAction({ value, label, field, help, icon: Icon, compact, onCopied }) {
  const [status, setStatus] = useState("");
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value) return null;

  async function copy(event) {
    event.stopPropagation();
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
      onCopied?.(field);
      timer.current = setTimeout(() => setStatus(""), 1800);
    } catch {
      setStatus("manual");
    }
  }
  const copied = status === "Copied";
  const Button = compact ? ActionButton : "button";
  return <>
    <Button type="button" className={compact ? "icon-btn copy-action" : "hc-control copy-action"}
            onClick={copy} aria-label={copied ? "Copied" : label} data-copied={copied}>
      {copied ? <Check size={16} /> : <Icon size={16} />}
      {!compact && <span>{copied ? "Copied" : label}</span>}
      {compact && !onCopied && <span className="sr-only" role="status">{copied && field + " Copied"}</span>}
    </Button>
    {status === "manual" && <Dialog title={label} onClose={() => setStatus("")}>
      <p className="text-sm mb-3">{help}</p>
      <input className="hc-control w-full" value={value} readOnly onFocus={(e) => e.target.select()}
             onClick={(e) => e.currentTarget.select()} aria-label={field} />
    </Dialog>}
  </>;
}

export function TeamCodeButton({ code, compact = false, onCopied }) {
  return <CopyAction compact={compact} onCopied={onCopied} value={code} field="Team Code" label="Copy Team Code" icon={Copy}
                     help="Select and copy this code, then paste it into the TFT Team Planner." />;
}

export function BoardCodeButton({ code }) {
  return <CopyAction key={code} value={code} field="Board Code" label="Copy Board Code" icon={Copy}
                     help="Paste this code into the TFT Team Planner to import the champions on the positioning board." />;
}

export function CompCopyActions({ comp, sliceId, compact = false, linkOnly = false, onCopied }) {
  const code = comp.lineup_code || comp.team_code;
  return <>
    <CopyAction compact={compact} onCopied={onCopied} value={compLink(comp.sig, sliceId)} field="Comp Link"
                label="Copy Comp Link" icon={Link2} help="Copy this link to open the same comp guide and ranked sample." />
    {linkOnly ? null : code ? <TeamCodeButton compact={compact} onCopied={onCopied} code={code} /> :
      <CopyAction compact={compact} onCopied={onCopied} value={comp.board?.map((u) => u.name).filter(Boolean).join(", ")}
                  field="Champion Names" label="Copy Champion Names" icon={Copy}
                  help="A Team Planner code is unavailable for this lineup. You can copy the champion names here." />}
  </>;
}
