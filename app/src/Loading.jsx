import React from "react";
import { preferredLayout } from "./compLayout.js";
import "./loading.css";

const slots = (count, render = i => <i key={i} />) => Array.from({ length: count }, (_, i) => render(i));

function Board() {
  return <div className="sk-board">{slots(4, i => <div key={i}>{slots(7)}</div>)}</div>;
}

// Reserve the same space as the pinned guide, including its mobile strip.
export function LoadingReference({ listing }) {
  return <>
    <div aria-hidden="true" className="sk-reference rk-strip">
      <div className="sk-stack"><i /><i /></div>
      <div className="rk-shortcuts">
        <div className="sk-parts">{slots(3)}</div>
        <div className="sk-actions" />
      </div>
    </div>
    {listing && <div aria-hidden="true" className="sk-reference rk-side">
      <div className="sk-stack"><i /><i /></div>
      <div className="sk-parts">{slots(3)}</div>
      <div className="sk-stack"><i /><i /></div>
      <div className="sk-parts">{slots(10)}</div>
      <Board />
    </div>}
  </>;
}

function Row({ ranked }) {
  return <div className={ranked ? "sk-row sk-ranked" : "sk-row comp-grid"}>
    <i className="sk-tier" />
    <div className="sk-stack"><i /><i /></div>
    <div className="sk-roster">
      <div>{slots(10)}</div>
      {!ranked && <><div className="sk-loadouts">{slots(2)}</div><i /></>}
    </div>
    <div className="sk-stats">{slots(ranked ? 3 : 4)}</div>
    <i className="sk-actions" />
  </div>;
}

function Lineups({ ranked }) {
  const layout = ranked ? "ranked" : preferredLayout();
  return <div className="loading-lineups" aria-hidden="true" data-layout={layout}>
    {!ranked && <div className="sk-tools">{slots(4)}</div>}
    {layout === "tiers" ? slots(2, i =>
      <div className="sk-band" key={i}>
        <i />
        <div className="tier-tiles">{slots(9, j =>
          <div className="sk-tile" key={j}>{slots(4)}</div>)}</div>
      </div>) : layout === "cards" ? slots(4, i =>
      <div className="sk-card" key={i}><Row /></div>) :
      slots(ranked ? 8 : 4, i => <Row key={i} ranked={ranked} />)}
  </div>;
}

function Records() {
  return <div className="sk-records">
    {slots(7, i => <div key={i}><i /><i /><i /><i /></div>)}
  </div>;
}

export function LoadingBoards({ listing, ranked, tab, title }) {
  return <div className="loading-boards" role="status">
    <span className="loading-caption">Loading {listing ? "Ranked Boards" : title}…</span>
    {listing ? <Lineups ranked={ranked} /> : <div className="sk-data" aria-hidden="true">
      {tab === "advisor" && <>
        <div className="sk-parts">{slots(10)}</div>
        <div className="sk-tools"><i /><i /></div>
      </>}
      <Records />
    </div>}
  </div>;
}

function Panel({ pane }) {
  if (pane !== "quick") return <Records />;
  return <div className="sk-panels">
    <div>
      <div className="sk-priorities">
        <i />
        {slots(2, i => <div key={i}>{slots(4)}</div>)}
        <i />
      </div>
      <div className="sk-stack"><i /><i /><i /></div>
      <div className="sk-tools">{slots(5)}</div>
    </div>
    <Board />
  </div>;
}

export function LoadingDetail({ pane = "quick", guide = false }) {
  return <div className="sk-detail" role="status">
    <span className="sr-only">{guide ? "Loading Build Data" : "Loading Detail"}</span>
    <div aria-hidden="true">
      {guide ? <>
        <div className="build-overview">{slots(6, i => <div className="sk-stack" key={i}><i /><i /></div>)}</div>
        <i className="sk-scope" />
        <div className="comp-detail">
          <div className="sk-tabs">{slots(6)}</div>
          <div className="detail-body"><Panel pane={pane} /></div>
        </div>
      </> : <Panel pane={pane} />}
    </div>
  </div>;
}
