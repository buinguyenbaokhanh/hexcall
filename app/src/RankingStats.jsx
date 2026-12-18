import React, { useState } from "react";
import { ChevronRight, Info } from "lucide-react";
import Dialog from "./Dialog.jsx";
import { sampleLabel } from "./feed.js";
import { LARGE_SAMPLE, SMALL_SAMPLE, placementInterval, rankingCoverage, sampleConfidence } from "./rankingStats.js";
import "./ranking-stats.css";

const num = n => n.toLocaleString("en-US");
const comps = n => num(n) + (n === 1 ? " comp" : " comps");
const boards = n => num(n) + (n === 1 ? " board" : " boards");

function Signal({ level }) {
  return <span className="sc-signal" data-confidence={level} aria-hidden><i /><i /><i /></span>;
}

export function ConfidenceKey() {
  return <div className="sc-key">
    <h4>Sample confidence</h4>
    <div className="sc-bands">
      {[["Limited", "Under " + SMALL_SAMPLE], ["Moderate", SMALL_SAMPLE + "–" + (LARGE_SAMPLE - 1)],
        ["High", LARGE_SAMPLE + "+"]].map(([level, range]) =>
        <div key={level}><b><Signal level={level} />{level}</b><small>{range} boards</small></div>)}
    </div>
    <p>These labels describe sample size. Larger samples usually give steadier averages, but even a large sample can overrepresent late-game finishes.</p>
  </div>;
}

function CoverageDetails({ data, label, patch }) {
  const { ranked, total, percent, excluded, floor, discovery, emerging, below } = data;
  return <div className="sc-details">
    <div>
      <p className="sc-source">{[label, patch && "Patch " + patch].filter(Boolean).join(" · ")}</p>
      <div className="sc-head"><b>{percent}</b><span>{num(ranked)} of {num(total)} final boards</span></div>
      <div className="sc-track" aria-hidden><i style={{ width: 100 * ranked / total + "%" }} /></div>
      <div className="sc-row"><i />Ranked · {comps(data.comps)}<b>{boards(ranked)}</b></div>
      <div className="sc-row"><i />Below {num(floor)} boards per comp<b>{boards(excluded)}</b></div>
    </div>
    <section>
      <h4>Why some comps are missing</h4>
      <p>We group final boards by main trait and estimated carry. Each board counts once. Comps need {num(floor)} boards to rank because a few games can skew smaller samples.</p>
      {(!!emerging?.comps || !!below?.comps) && <div className="sc-breakdown">
        {!!emerging?.comps && <div><b>Emerging · {comps(emerging.comps)}</b><span>{emerging.partial && "At least "}{boards(emerging.boards)}</span></div>}
        {!!below?.comps && <div><b>Under {num(discovery)} boards · {comps(below.comps)}</b><span>{boards(below.boards)}</span></div>}
      </div>}
      <p>{discovery < floor && <>Comps with {num(discovery)}–{num(floor - 1)} boards appear as emerging. Smaller groups stay hidden. </>}
        {emerging?.partial && "Incomplete daily counts make the emerging total a minimum. "}
        Play rates use all sampled boards. Coverage ignores list filters, bookmarks and earlier patches.</p>
    </section>
    <ConfidenceKey />
  </div>;
}

export function CoverageButton({ context }) {
  const [open, setOpen] = useState(false);
  const { stats, manifest, sliceId } = context;
  const data = rankingCoverage(stats);
  if (!data || manifest.is_synthetic) return null;
  const label = sampleLabel(stats.slice_label || manifest.slices.find(s => s.id === sliceId)?.label);
  const hint = comps(data.comps) + (data.comps === 1 ? " covers " : " cover ") + num(data.ranked) + " of " + num(data.total) + " final boards";
  return <>
    <button type="button" className="coverage-button" aria-haspopup="dialog"
      title={hint} aria-description={hint} onClick={() => setOpen(true)}>
      <i aria-hidden style={{ "--share": 100 * data.ranked / data.total + "%" }} />
      <span><b>{data.percent}</b> Coverage</span><Info size={14} aria-hidden />
    </button>
    {open && <Dialog focusTitle title="Ranking Coverage" onClose={() => setOpen(false)}>
      <CoverageDetails data={data} label={label} patch={stats.patch_label || stats.patch} />
    </Dialog>}
  </>;
}

export function SampleConfidence({ comp, onOpen, compact = false }) {
  const level = sampleConfidence(comp.n);
  if (!level) return null;
  const hint = !compact && comp.evidence?.skewed && comp.evidence.hint;
  const props = { className: "sample-confidence", "data-compact": compact,
    title: level + " sample confidence · " + boards(comp.n) };
  const body = <>
    <span className="sc-level"><Signal level={level} />{level} confidence</span>
    {hint && <span className="comp-sample">{hint}</span>}
    {onOpen && !compact && <ChevronRight size={13} aria-hidden />}
  </>;
  return onOpen ? <button type="button" {...props} aria-haspopup="dialog"
    aria-label={level + " sample confidence for " + comp.name}
    aria-description={comp.caution || undefined} onClick={() => onOpen(comp)}>{body}</button>
    : <span {...props}>{body}</span>;
}

export function PlacementConfidence({ comp, view }) {
  const n = view?.boards ?? comp.n;
  const level = sampleConfidence(n);
  if (!level) return null;
  const interval = placementInterval(comp, view);
  return <div className="sc-estimate">
    <div><b><Signal level={level} />{level} sample confidence</b><span>{boards(n)}</span></div>
    {interval && <p>Average placement · Approx. 95% interval <strong>{interval}</strong></p>}
    <details>
      <summary>How to read this</summary>
      <p>Confidence is a sample-size guide. Under {SMALL_SAMPLE} boards is limited, {SMALL_SAMPLE}–{LARGE_SAMPLE - 1} is moderate and {LARGE_SAMPLE}+ is high. It says nothing about how strong the comp is.</p>
      {interval && <p>The approximate 95% confidence interval uses the mean ± 1.96 standard errors. It estimates how precise the average is. Your own finish can still be 1st to 8th. Shared lobbies and repeat players can make this range too narrow.</p>}
    </details>
  </div>;
}
