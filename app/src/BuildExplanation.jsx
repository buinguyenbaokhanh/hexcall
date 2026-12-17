import React, { useEffect, useRef, useState } from "react";
import { GitFork, Lightbulb, Loader2, ShieldAlert, Sparkles } from "lucide-react";
import { apiBase, staticMode } from "./feed.js";
import { useFocus } from "./focus.jsx";
import { coachFacts } from "./coachFacts.js";
import { generateBrief } from "./coachModel.js";
import "./coach.css";

const topics = [
  ["fit", "Why This Pick", Lightbulb], ["risk", "Risks", ShieldAlert], ["pivot", "Pivot", GitFork],
];

function Answer({ topic, facts, instant, enabled, options, summary }) {
  const request = useRef(null);
  const [expanded, expand] = useState(false);
  const [selection, select] = useState(null);
  const [status, setStatus] = useState("");
  useEffect(() => () => request.current?.abort(), []);

  async function ask() {
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => {
      controller.abort();
      setStatus("error");
    }, 10000);
    controller.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
    setStatus("busy");
    try {
      if (staticMode && !globalThis.LanguageModel) throw new Error("No installed model");
      const rows = await generateBrief({ topic, facts, apiBase, signal: controller.signal,
        model: staticMode ? globalThis.LanguageModel : null });
      if (controller.signal.aborted) return;
      // Keep the answer on topic if the model picked only supporting context.
      select(rows.some(row => options.includes(row)) ? rows : [instant[0], ...rows.slice(0, 2)]);
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      clearTimeout(timeout);
    }
  }

  const busy = status === "busy";
  const ai = status === "ready";
  return <>
    {enabled && facts.length > 2 && <button type="button" className="coach-ai" disabled={busy}
      title={staticMode ? "Summarise this build on your device" : "Summarise these build facts with the configured model"}
      onClick={() => selection ? setStatus(ai ? "" : "ready") : ask()}>
      {busy ? <Loader2 className="animate-spin" size={14} /> : <Sparkles size={14} />}
      {busy ? "Summarising…" : ai ? "Show Original" : "AI Brief"}
    </button>}
    <div className="coach-answer" aria-live="polite" aria-atomic="true">
      {ai && <small>AI Summary · {staticMode ? "On Device" : "Server"} · Selected from this build</small>}
      {!ai && summary && <p>{!expanded && summary + " "}
        <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? "Hide Evidence" : "Evidence"}
        </button>
      </p>}
      {(ai || !summary || expanded) && (ai ? selection : instant).map(({ id, text }) => <p key={id}>{text}</p>)}
      {!ai && topic === "risk" && options.length > instant.length && <details>
        <summary>More Risks ({options.length - instant.length})</summary>
        {options.slice(instant.length).map(({ id, text }) => <p key={id}>{text}</p>)}
      </details>}
      {status === "error" && <small>AI unavailable. Showing the instant explanation.</small>}
    </div>
  </>;
}

export default function BuildExplanation(props) {
  const { comp, stats, game, plan, analysis, itemMeta } = props;
  const [topic, choose] = useState("fit");
  const [enabled, enable] = useState(!staticMode);
  useEffect(() => {
    if (!staticMode || !globalThis.LanguageModel?.availability) return;
    let live = true;
    Promise.resolve().then(() => globalThis.LanguageModel.availability())
      .then(state => { if (live) enable(state === "available"); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const { setFocus } = useFocus();
  const primary = (plan?.crafts || comp.match?.gear)?.[0]?.id;
  const item = itemMeta[primary]?.name || stats.item_names?.[primary];
  useEffect(() => {
    if (staticMode) return;
    setFocus({ kind: "comp", name: comp.name, item });
    return () => setFocus(null);
  }, [comp.name, item, setFocus]);

  const answers = coachFacts(props);
  const active = answers[topic].length ? topic : "fit";
  const options = answers[active];
  const instant = options.slice(0, active === "pivot" && ["gap", "rivals"].includes(options[2]?.id) ? 3 : 2);
  // Supply a few supporting facts so the brief can explain a trade-off.
  const facts = [...options, ...(active === "fit" ? [...answers.risk.slice(0, 2), ...answers.pivot.slice(0, 2)] : answers.fit.slice(0, 2))]
    .filter(f => f.text.length <= 420).slice(0, 16);
  // Discard in-flight and completed selections on every material input change.
  const key = JSON.stringify([active, stats.slice_id, stats.patch, comp.sig, plan?.key, game,
    analysis?.items.map(r => [r.id, r.holder?.id]), facts]);
  if (!instant.length) return null;
  return <section className="ad-coach" aria-label="Build Explanation" data-topic={active}>
    <div className="coach-topics" role="group" aria-label="Explanation Topic">
      {topics.map(([id, label, Icon]) => !!answers[id].length &&
        <button key={id} type="button" aria-pressed={id === active} onClick={() => choose(id)}>
          <Icon size={14} aria-hidden />{label}
        </button>)}
    </div>
    <Answer key={key} {...{ facts, enabled, instant, options }} topic={active}
      summary={active === "fit" && ["comparison", "holder_1"].includes(instant[0].id) ? props.summary : null} />
  </section>;
}
