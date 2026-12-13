import React, { useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, Check, ChevronDown, Info, Plus, RotateCcw, Search, X,
} from "lucide-react";
import { AugmentIcon, ChampionIcon, ItemIcon, carryIdFromSig } from "./icons.jsx";
import { rankComps, pivotAdvice, augmentTypes, fitScore } from "./fit.jsx";
import { TeamCodeButton } from "./TeamCodeButton.jsx";
import "./advisor.css";

const RARITY = { Silver: "#bbccde", Gold: "#ffcf76", Prismatic: "#96eddf" };
const STAGES = ["2-1", "3-2", "4-2"];
const EMPTY = [null, null, null];
const normalize = (s) => s.toLowerCase().replace(/['’]/g, "").trim();

// The same augment often has multiple catalogue IDs. Keep separate entries
// when the named champions or traits differ (e.g. the Beast Within variants).
function catalogue(meta, ctx) {
  const entries = new Map();
  for (const [id, m] of Object.entries(meta || {})) {
    if (!m.name) continue;
    const units = (m.refs?.champions || []).map((key) => ctx.championNames[key] || key);
    const traits = (m.refs?.traits || []).map((key) => ctx.traitNames[key] || key);
    const key = JSON.stringify([normalize(m.name), units, traits]);
    const previous = entries.get(key);
    if (previous && (previous.rarity || !m.rarity)) continue;
    const tags = [...traits, ...units, ...augmentTypes(m)];
    entries.set(key, {
      ...m, id, tags, term: normalize(m.name),
      searchable: normalize([m.name, ...tags, m.description].join(" ")),
    });
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function AugmentPicker({ entries, chosen, slot, onPick, search }) {
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState("All");
  const [limit, setLimit] = useState(30);
  const [detail, setDetail] = useState(null);
  const list = useRef(null);
  const [expanded, setExpanded] = useState(!chosen.some(Boolean));
  const term = normalize(query);
  const matches = useMemo(() => {
    const words = term.split(/\s+/);
    const rank = (a) => a.term === term ? 0 : a.term.startsWith(term) ? 1 : a.term.includes(term) ? 2 : 3;
    const rows = entries.filter((a) => (rarity === "All" || a.rarity === rarity)
      && words.every((word) => a.searchable.includes(word)));
    return term ? rows.sort((a, b) => rank(a) - rank(b)) : rows;
  }, [entries, term, rarity]);
  const selected = (a) => chosen.findIndex((pick) => pick?.term === a.term);

  function filter(text, tier) {
    setQuery(text);
    setRarity(tier);
    setLimit(30);
    setDetail(null);
    list.current.scrollTop = 0;
  }

  function pick(a) {
    if (!a || (selected(a) !== -1 && selected(a) !== slot)) return;
    onPick(a.id);
  }

  return (
    <section className="advisor-picker advisor-panel" aria-label="Augment picker" data-compact={!expanded || undefined}>
      <div className="advisor-line">
        <h2>{chosen[slot] ? "Replace" : "Choose"} {STAGES[slot]} augment</h2>
        <small role="status">{matches.length} {matches.length === 1 ? "result" : "results"}</small>
        {chosen.some(Boolean) && <button className="advisor-browse advisor-text" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>{expanded ? "Hide list" : "Browse"} <ChevronDown size={14} /></button>}
      </div>
      <div className="advisor-search">
        <Search size={16} aria-hidden="true" />
        <input ref={search} aria-label="Search augments" placeholder="Search augments, units or effects"
               value={query} onFocus={() => setExpanded(true)} onChange={(e) => filter(e.target.value, rarity)}
               onKeyDown={(e) => {
                 if (e.key === "Enter" && term && !e.nativeEvent.isComposing) {
                   e.preventDefault();
                   pick(matches[0]);
                 }
                 if (e.key === "Escape") filter("", rarity);
               }} />
        {query && <button aria-label="Clear search" onClick={() => { filter("", rarity); search.current.focus(); }}><X size={16} /></button>}
      </div>
      <div className="advisor-filter" role="group" aria-label="Filter by rarity">
        {["All", ...Object.keys(RARITY)].map((r) => (
          <button key={r} aria-pressed={rarity === r} style={{ "--rarity": RARITY[r] }}
                  onClick={() => filter(query, r)}>{r}</button>
        ))}
      </div>
      <div ref={list} className="advisor-list scroll-thin">
        {matches.slice(0, limit).map((a) => {
          const index = selected(a);
          const open = detail === a.id;
          const blocked = index !== -1 && index !== slot;
          return (
            <div className="advisor-entry" key={a.id} style={{ "--rarity": RARITY[a.rarity] }}>
              <div className="advisor-line">
                <button className="advisor-add" onClick={() => pick(a)} disabled={blocked}
                        aria-label={blocked ? `${a.name} selected at ${STAGES[index]}` : `Choose ${a.name} for ${STAGES[slot]}`}
                        aria-describedby={`augment-${a.id}`}>
                  <AugmentIcon src={a.icon} name={a.name} size={32} />
                  <span>
                    <strong>{a.name}</strong>
                    <small id={`augment-${a.id}`}>{index !== -1 ? `Selected at ${STAGES[index]}`
                      : [a.rarity, ...a.tags.slice(0, 3)].filter(Boolean).join(" · ")}</small>
                  </span>
                  {index !== -1 ? <Check size={15} /> : <Plus size={15} />}
                </button>
                {a.description && (
                  <button className="advisor-toggle" aria-label={`Effect of ${a.name}`} aria-expanded={open}
                          onClick={() => setDetail(open ? null : a.id)}><ChevronDown size={16} /></button>
                )}
              </div>
              {open && <p className="advisor-effect">{a.description}</p>}
            </div>
          );
        })}
        {matches.length > limit && <button className="advisor-text" onClick={() => setLimit(limit + 30)}>Show more augments</button>}
        {!matches.length && <div className="advisor-empty">
          <p>No matching augments.</p>
          {rarity !== "All" && <button className="advisor-text" onClick={() => filter(query, "All")}>Search all rarities</button>}
          <button className="advisor-text" onClick={() => filter("", "All")}>Clear filters</button>
        </div>}
      </div>
    </section>
  );
}

function BuildPlan({ comp, itemMeta, stats }) {
  const board = comp.board || [];
  const holder = board.find((u) => u.carry && u.items?.length) || board.find((u) => u.items?.length);
  if (!holder) return <p className="advisor-note">Too few repeated item builds for this comp.</p>;

  const components = new Map();
  for (const id of holder.items) {
    for (const c of itemMeta?.[id]?.recipe || []) {
      components.set(c.id, { ...c, n: (components.get(c.id)?.n || 0) + 1 });
    }
  }
  return (
    <div className="advisor-items">
      <h4>Item build for {holder.name}</h4>
      <div>
        {holder.items.map((id, i) => {
          const name = itemMeta?.[id]?.name || stats.item_names?.[id] || id;
          return <span key={i}><ItemIcon src={holder.item_icons?.[i] || itemMeta?.[id]?.icon}
                       name={name} size={23} meta={itemMeta?.[id]} />{name}</span>;
        })}
      </div>
      {components.size > 0 && <p>Components · {[...components.values()].sort((a, b) => b.n - a.n)
        .map((c) => c.name + (c.n > 1 ? ` ×${c.n}` : "")).join(", ")}</p>}
    </div>
  );
}

function CompCard({ comp, stats, onOpen, featured, itemMeta }) {
  const carry = comp.board?.find((u) => u.carry);
  const p = comp.profile;
  return (
    <article className="advisor-board advisor-panel" data-featured={featured || undefined}>
      <div className="advisor-line">
        <button className="advisor-open" onClick={() => onOpen(comp)} aria-label={`View build for ${comp.name}`}>
          <ChampionIcon src={carry?.icon || stats.champion_icons?.[carryIdFromSig(comp.sig)]}
                        name={carry?.name || comp.name} size={42} />
          <span>
            <strong>{comp.name} <ArrowUpRight size={14} /></strong>
            <small>{(comp.top4_rate * 100).toFixed(1)}% top 4 · {comp.n.toLocaleString()} boards</small>
          </span>
        </button>
        <div className="advisor-stat">
          <strong style={{ color: comp.avg_placement < stats.baseline_placement ? "var(--signal)" : "var(--text)" }}>
            {comp.avg_placement.toFixed(2)}
          </strong>
          <small>Avg. place</small>
        </div>
      </div>
      <div className="advisor-actions">
        {comp.board?.length > 0 && <div className="advisor-roster">
          {comp.board.map((u) => <ChampionIcon key={u.id} name={u.name} src={u.icon} size={30}
                        className={u.carry ? "advisor-carry" : ""} />)}
        </div>}
        <TeamCodeButton code={comp.team_code} />
      </div>
      {featured && <>
        <div className="advisor-explain">
          {p?.finish_level && <p>Typical finish · Level {p.finish_level}
            {p.reroll && p.three_stars?.length > 0 && ` · Reroll ${p.three_stars.join(", ")}`}</p>}
          {comp.fitPer.map(({ aug, reasons }) => (
            <p key={aug.id} data-unmatched={!reasons.length || undefined}>
              <strong>{aug.name}</strong> {reasons.join(" ") || "No specific link to this board."}
            </p>
          ))}
        </div>
        <BuildPlan comp={comp} itemMeta={itemMeta} stats={stats} />
      </>}
    </article>
  );
}

function NextAugments({ comp, entries, chosen, slot, onPick, ctx }) {
  const rows = useMemo(() => entries
    .filter((a) => !chosen.some((pick) => pick?.term === a.term))
    .map((aug) => ({ aug, ...fitScore(aug, comp, ctx) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6), [entries, chosen, comp, ctx]);
  if (!rows.length) return null;
  return (
    <div className="advisor-next">
      <h3>Try another augment at {STAGES[slot]}</h3>
      <div>
        {rows.map(({ aug, reasons }) => (
          <button key={aug.id} onClick={() => onPick(aug.id, slot)}>
            <AugmentIcon src={aug.icon} name={aug.name} size={28} />
            <span><strong>{aug.name}</strong><small>{reasons[0]}</small></span>
            <Plus size={15} />
          </button>
        ))}
      </div>
    </div>
  );
}

function BoardResults({ chosen, entries, stats, ctx, onOpenComp, itemMeta, onPick, slot }) {
  const picks = chosen.filter(Boolean);
  const comps = useMemo(() => Object.entries(stats.comps || {}).map(([sig, c]) => ({
    sig, name: stats.comp_names?.[sig] || sig, ...c,
  })), [stats]);
  const ranked = useMemo(() => rankComps(comps, chosen, ctx), [comps, chosen, ctx]);
  const matches = ranked.filter((c) => c.fit > 0);
  const best = matches[0];
  const opening = picks.length > 1 && chosen[0] && rankComps(comps, [chosen[0]], ctx)[0];
  const advice = opening && pivotAdvice(opening, ranked, chosen[2] ? 2 : 1);
  const nextSlot = chosen[slot] ? chosen.indexOf(null) : slot;
  const cardProps = { stats, itemMeta, onOpen: onOpenComp };

  return (
    <section className="advisor-results" aria-label="Comp suggestions">
      <div className="advisor-line">
        <h2 aria-live="polite">{best ? "Closest match" : "Top comps by placement"}</h2>
        <a className="advisor-text" href="#/comps">All comps <ArrowUpRight size={14} /></a>
      </div>
      {comps.length > 0 && <p className="advisor-note" role="status">
        {!picks.length ? "Choose an augment to find matching comps and see their item builds."
          : !best ? "No specific match for these picks. These are the top boards overall."
          : `${matches.length} ${matches.length === 1 ? "comp matches" : "comps match"} at least one pick. Sorted by inferred fit, then average placement.`}
      </p>}
      {!comps.length && <p className="advisor-empty">No comps in this sample. Try a different sample above.</p>}
      {best ? <>
        <CompCard key={best.sig} comp={best} {...cardProps} featured />
        {advice && <p className="advisor-note">
          {advice.kind === "reinforce" ? "Your opening comp is still the closest match." :
            <><button className="advisor-text" onClick={() => onOpenComp(advice.anchor)}>{advice.anchor.name}</button>
              {" "}was the closest match for your first pick. {advice.kind === "pivot"
                ? `${best.name} also averages ${advice.gain.toFixed(2)} places better. Compare the builds before switching.`
                : chosen[2] ? "A late switch can mean rebuilding your team and items."
                : "The new match has little or no placement advantage."}</>}
        </p>}
        {nextSlot !== -1 && <NextAugments comp={best} entries={entries} chosen={chosen} ctx={ctx}
                                          slot={nextSlot} onPick={onPick} />}
        {matches.length > 1 && <h3>Other matches</h3>}
        {matches.slice(1, 5).map((c) => <CompCard key={c.sig} comp={c} {...cardProps} />)}
      </> : ranked.slice(0, 3).map((c) => <CompCard key={c.sig} comp={c} {...cardProps} />)}
      <div className="advisor-note"><Info size={15} /><p>Fit is inferred from augment effects and board patterns.
        Placement and top 4 reflect the entire comp sample. The match data omits augment picks.</p></div>
    </section>
  );
}

function restoreDraft(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (Array.isArray(saved) && saved.length === STAGES.length) return saved;
  } catch { /* A private browsing session may block storage. */ }
  return EMPTY;
}

function Draft({ entries, storageKey, ...props }) {
  const [ids, setIds] = useState(() => restoreDraft(storageKey));
  const chosen = useMemo(() => ids.map((id) => entries.find((a) => a.id === id) || null), [ids, entries]);
  const [slot, setSlot] = useState(() => Math.max(0, chosen.indexOf(null)));
  const [revision, setRevision] = useState(0);
  const filled = chosen.filter(Boolean).length;
  const search = useRef(null);
  const stages = useRef([]);

  function update(next, active) {
    setIds(next);
    setSlot(active);
    setRevision((i) => i + 1);
    stages.current[active]?.focus({ preventScroll: true });
    stages.current[active]?.scrollIntoView({ block: "nearest" });
    try {
      if (next.some(Boolean)) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The draft still works in memory. */ }
  }

  function pick(id, target = slot) {
    const next = chosen.map((a, i) => i === target ? id : a?.id ?? null);
    const empty = next.indexOf(null);
    update(next, !id || empty === -1 ? target : empty);
  }

  return (
    <div className="advisor">
      <div className="advisor-line">
        <h2>Your augments <small aria-live="polite">{filled} / 3</small></h2>
        <button className="advisor-text" disabled={!filled} onClick={() => update(EMPTY, 0)}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <div className="advisor-stages">
        {STAGES.map((stage, i) => {
          const aug = chosen[i];
          return (
            <div className="advisor-stage" key={stage} data-active={i === slot || undefined}>
              <button ref={(el) => { stages.current[i] = el; }} aria-pressed={i === slot}
                      aria-label={`Stage ${stage}, ${aug?.name || "empty"}`}
                      onClick={() => { setSlot(i); search.current?.focus(); }}>
                {aug ? <AugmentIcon name={aug.name} src={aug.icon} size={36} /> : <span className="advisor-plus"><Plus size={19} /></span>}
                <span><small>Stage {stage}</small><strong>{aug?.name || "Add augment"}</strong></span>
              </button>
              {aug && <button aria-label={`Remove ${aug.name}`} className="advisor-remove"
                       onClick={() => pick(null, i)}><X size={16} /></button>}
            </div>
          );
        })}
      </div>
      <div className="advisor-columns">
        <div>
          <AugmentPicker key={revision} entries={entries} chosen={chosen} slot={slot} onPick={pick} search={search} />
        </div>
        <BoardResults {...props} entries={entries} chosen={chosen} onPick={pick} slot={slot} />
      </div>
    </div>
  );
}

export default function Advisor({ stats, augmentMeta, itemMeta, traitMeta, onOpenComp, catalogLoading, onRetry }) {
  const ctx = useMemo(() => ({
    championNames: stats.champion_names || {},
    traitNames: { ...stats.trait_names, ...Object.fromEntries(
      Object.entries(traitMeta || {}).map(([key, m]) => [key, m.name || key])) },
  }), [stats, traitMeta]);
  const entries = useMemo(() => catalogue(augmentMeta, ctx), [augmentMeta, ctx]);
  const storageKey = `hexcall:advisor:${stats.tft_set || stats.patch}`;
  if (!entries.length) {
    return <section className="advisor-empty advisor-panel" role="status">
      {catalogLoading ? "Loading augments…" : <>
        <p>The augment catalogue is unavailable for this sample.</p>
        {onRetry && <button className="advisor-text" onClick={() => onRetry()}>Try again</button>}
        <a className="advisor-text" href="#/comps">Browse comps</a>
      </>}
    </section>;
  }
  return <Draft key={storageKey} storageKey={storageKey} entries={entries}
                ctx={ctx} stats={stats} itemMeta={itemMeta} onOpenComp={onOpenComp} />;
}
