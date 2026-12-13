import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import Dialog from "./Dialog.jsx";

export function TeamCodeButton({ code, compact = false }) {
  const [status, setStatus] = useState("");
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!code) return null;

  async function copy(event) {
    event.stopPropagation();
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(code);
      setStatus("Copied");
      timer.current = setTimeout(() => setStatus(""), 1800);
    } catch {
      // Browsers may deny the clipboard even on a secure connection.
      setStatus("manual");
    }
  }
  const copied = status === "Copied";
  return <>
    <button className={compact ? "icon-btn" : "hc-control"} onClick={copy}
            title="Copy team code for TFT Team Planner" aria-label={copied ? "Copied" : "Copy team code"}>
      {copied ? <Check size={16} color="var(--signal)" /> : <Copy size={15} />}
      {!compact && <span>{copied ? "Copied" : "Team code"}</span>}
    </button>
    {status === "manual" && <Dialog title="Copy team code" onClose={() => setStatus("")}>
      <p className="text-sm mb-3">Select and copy this code, then paste it into the TFT Team Planner.</p>
      <input className="hc-control w-full" value={code} readOnly onFocus={(e) => e.target.select()} aria-label="Team code" />
    </Dialog>}
  </>;
}
