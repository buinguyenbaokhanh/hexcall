import React, { useEffect, useMemo, useState } from "react";
import {
  Search, AlertTriangle, AlertCircle, CheckCircle2, Loader2, Target, ArrowUpRight, ChevronDown,
} from "lucide-react";
import { ChampionIcon, ItemButton, ItemIcon } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { TraitBadge } from "./TraitBadge.jsx";
import { sampleLabel } from "./feed.js";
import LocalReview from "./LocalReview.jsx";
import { COST_COLORS, num } from "./table.jsx";
import "./review-api.css";

const PLATFORMS = [
  ["na1","NA"],["euw1","EUW"],["eun1","EUNE"],["kr","KR"],["jp1","JP"],["br1","BR"],
  ["sg2","SEA"],["vn2","VN"],["th2","TH"],["ph2","PH"],["tw2","TW"],["oc1","OCE"],
  ["la1","LAN"],["la2","LAS"],["tr1","TR"],["ru","RU"],
];

const SEV = {
  high:   { Icon: AlertTriangle, color: "var(--danger)" },
  medium: { Icon: AlertCircle,   color: "var(--warn)" },
  ok:     { Icon: CheckCircle2,  color: "var(--signal)" },
};

const TONE = { good: "var(--signal)", bad: "var(--danger)", accent: "var(--accent)", neutral: "var(--dim)" };

const STAR_COLOR = { 1: "#9FB0C4", 2: "#C9A227", 3: "#F0B429", 4: "#8FE3D2" };

function timeAgo(ms) {
  if (!ms) return "";
  const h = Math.floor((Date.now() - ms) / 3600000);
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d}d ago` : `${Math.floor(d / 30)}mo ago`;
}

function ReviewItems({ items, icons, lookup }) {
  return <span className="flex flex-wrap justify-center gap-1" title={!lookup ? items?.join(", ") : undefined}>
    {items?.map((name, i) => {
      if (!lookup) return <ItemIcon key={i} plain name={name} src={icons?.[i]} size={26} />;
      const { id, meta } = lookup(name);
      return <ItemButton key={i} itemId={id} meta={meta} name={meta?.name || name}
                         src={icons?.[i] || meta?.icon} size={28} />;
    })}
  </span>;
}

function BoardUnit({ unit, matchingSet, lookup }) {
  const color = COST_COLORS[unit.cost] || "var(--line)";
  const stars = Math.min(unit.star || 0, 4);
  const label = `${unit.name}${unit.cost ? ` · ${unit.cost}-cost` : ""}${stars ? ` · ${stars}★` : ""}`;
  const portrait = <ChampionIcon src={unit.icon} name={unit.name} size={38} className="!rounded-md" />;
  return (
    <span className="flex flex-col items-center gap-[3px] shrink-0">
      <span className="sr-only">{label}</span>
      <span className="relative">
        <span className="flex rounded-md p-[1.5px]" style={{ border: `1.5px solid ${color}` }}>
          {matchingSet ? <ChampionButton unitId={unit.id} name={unit.name}>{portrait}</ChampionButton> : portrait}
        </span>
        {/* 1-star is the default state, so drawing a single star on every
            unpaired unit is noise -- only upgrades are called out. */}
        {stars > 1 && (
          <span className="pointer-events-none absolute -top-[7px] left-1/2 -translate-x-1/2 leading-none
                           px-[3px] py-[1px] rounded-[3px] whitespace-nowrap"
                style={{ fontSize: 11, letterSpacing: "-0.5px",
                         color: STAR_COLOR[stars] || "var(--text)",
                         background: "rgba(4,6,10,0.92)",
                         border: "1px solid rgba(0,0,0,0.6)" }}>
            {"★".repeat(stars)}
          </span>
        )}
      </span>
      <ReviewItems items={unit.items} icons={unit.item_icons} lookup={matchingSet ? lookup : null} />
    </span>
  );
}

/** Where you sit on one measured axis of playstyle. */
function AxisBar({ axis }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-[11px] w-[86px] text-right shrink-0" style={{ color: "var(--dim)" }}>
        {axis.left}
      </span>
      <span className="relative flex-1 h-[3px] rounded" style={{ background: "var(--faint)" }}>
        <span className="sr-only">{Math.round(axis.value * 100)}% towards {axis.right}</span>
        <span className="absolute w-[11px] h-[11px] rounded-full -top-1 -translate-x-1/2"
              style={{ left: `${axis.value * 100}%`, background: "var(--accent)" }} />
      </span>
      <span className="text-[11px] w-[86px] shrink-0" style={{ color: "var(--dim)" }}>{axis.right}</span>
    </div>
  );
}

function LeakCard({ leak, lookup }) {
  const cfg = SEV[leak.severity] || SEV.ok;
  const { Icon } = cfg;
  return (
    <div className="rounded-lg border px-4 py-3.5"
         style={{ background: "var(--surface)", borderColor: "var(--line)",
                  borderLeftWidth: 2, borderLeftColor: cfg.color }}>
      <div className="flex items-start gap-3">
        <Icon size={15} style={{ color: cfg.color }} className="mt-[2px] shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <span className="display text-[13px]">{leak.title}</span>
            <span className="mono text-[12px]" style={{ color: cfg.color }}>{leak.metric}</span>
          </div>
          <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--dim)" }}>{leak.detail}</p>
          {leak.builds?.map((b, i) => (
            <div className="review-items" key={i}>
              <strong>{b.carry} · {ordinal(b.placement)} Place</strong>
              {[
                ["Your Items", b.yours, b.yours_icons, b.your_n, b.your_place],
                ["Ranked Example", b.best, b.best_icons, b.best_n, b.best_place],
              ].map(([label, items, icons, n, avg]) =>
                <div key={label}>
                  <span>{label}</span>
                  <ReviewItems items={items} icons={icons} lookup={lookup} />
                  <span>{n > 0 && Number.isFinite(avg)
                    ? avg.toFixed(2) + " avg. · " + num(n) + " boards"
                    : "No ranked sample"}</span>
                </div>)}
            </div>
          ))}
          {leak.table?.length > 0 && <div className="review-comps">
            <div><span>Comp · Games</span><span>You</span><span>Ranked</span></div>
            {leak.table.map(r => <div key={r.comp}>
              <span>{r.comp} · {r.games}</span>
              <b style={{ color: r.gap > 0 ? "var(--warn)" : "var(--signal)" }}>{r.your_avg}</b>
              <span>{r.field_avg}</span>
            </div>)}
          </div>}
          {leak.examples?.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {leak.examples.map((ex, i) => (
                <span key={i} className="mono text-[10px] rounded px-2 py-1 border"
                      style={{ borderColor: "var(--line)", color: "var(--dim)" }}>
                  {ex.comp ? `${ex.comp} · ${ex.augment} ${ex.lift > 0 ? "+" : ""}${ex.lift}`
                           : `${ex.gold}g left · placed ${ex.placement}`}
                </span>
              ))}
            </div>
          )}

          {leak.caveat && (
            <p className="text-[11.5px] mt-2 leading-snug" style={{ color: "var(--muted)" }}>{leak.caveat}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Options({ label, options, value, choose }) {
  return <div className="review-options" role="group" aria-label={label}>
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id}
      onClick={() => choose(id)}>{text}</button>)}
  </div>;
}

const ordinal = n => n ? n + (["", "st", "nd", "rd"][n] || "th") : "—";
const pct = value => Number.isFinite(value) ? Math.round(value * 100) + "%" : "—";
const gamesLabel = n => n + (n === 1 ? " game" : " games");

function Results({ data, view }) {
  const { summary: s, lobby_comparable: solo, field_comparable, field_games } = view;
  const sample = [sampleLabel(data.compared_against), data.patch && "Patch " + data.patch].filter(Boolean).join(" · ");
  const peak = Math.max(1, ...Object.values(s.placement_counts || {}));
  const metrics = [["Games", s.games], ["Avg. Place", s.avg_placement?.toFixed(2) ?? "—"]];
  if (solo) metrics.push(["Top 4", pct(s.top4_rate)], ["Win Rate", pct(s.win_rate)]);
  return <section className="review-block" aria-label="Queue Results">
    <dl className="review-metrics">
      {metrics.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}
    </dl>
    <div className="review-context">
      {s.low_sample && <p className="review-small">Small sample. Treat these suggestions as ideas to test.</p>}
      {field_comparable
        ? <p>{sample}{Number.isFinite(s.field_avg) && (s.field_avg_measured
            ? " · Ranked avg. " : " · Lobby midpoint ") + s.field_avg.toFixed(2)}. Lower placement is better.</p>
        : field_games > 0
          ? <p>Ranked comparisons use {field_games} of {s.games} games that match this set and patch. {sample}.</p>
          : <p>{solo ? "These totals cover your own matches. Comparisons use the Ranked tab and games from this set and patch."
                     : "This mode uses a different lobby format. Only your results are shown."}</p>}
    </div>
    {solo && s.placement_counts && <details className="review-chart">
      <summary>Placement Breakdown <ChevronDown size={15} /></summary>
      <ol>{Object.entries(s.placement_counts).map(([place, n]) =>
        <li key={place} aria-label={ordinal(+place) + " place, " + gamesLabel(n)}>
          <strong>{n || ""}</strong>
          <span style={{ height: (n / peak) * 48 }} />
          {ordinal(+place)}
        </li>)}</ol>
    </details>}
  </section>;
}

function Practice({ tip, children }) {
  return <article className="review-block review-practice">
    <span><Target size={16} aria-hidden />Next Game</span>
    {children || <h3>{tip.title}</h3>}
    {tip.evidence || tip.metric ? <p>{tip.evidence || tip.metric}</p> : null}
    <p className="review-step">{tip.do}</p>
    {tip.check && <p className="review-check"><CheckCircle2 size={16} aria-hidden />{tip.check}</p>}
  </article>;
}

function Plan({ view, latest, lookup }) {
  const [selected, select] = useState(0);
  const plan = view.plan || [];
  const tip = plan[selected] || latest?.coaching;
  const checks = view.leaks || [];
  const current = checks.find(c => c.id === tip?.leak);
  const ordered = current ? [current, ...checks.filter(c => c !== current)] : checks;
  return <section className="review-stack" aria-label="Personal Coaching">
    {tip ? <Practice tip={tip}>
      {plan.length > 1 && <select aria-label="Practice Focus" value={selected} onChange={e => select(Number(e.target.value))}>
        {plan.map((p, i) => <option key={p.leak} value={i}>{p.title}</option>)}
      </select>}
    </Practice> : <p className="review-block">
      {view.lobby_comparable
        ? "There’s no clear pattern to practise yet. Compare your items and upgrades in Recent Games, then pick one decision to test next game."
        : "Open Recent Games to review your boards. Practice suggestions are available for standard solo matches."}
    </p>}
    {!!ordered.length && <details className="review-more">
      <summary>Match Evidence ({ordered.length}) <ChevronDown size={15} /></summary>
      <div className="review-stack">{ordered.map(c => <LeakCard key={c.id} leak={c} lookup={lookup} />)}</div>
    </details>}
  </section>;
}

function RecentGames({ games, stats, traitMeta, onOpenComp, lookup }) {
  const [selected, select] = useState(0);
  const g = games[selected];
  if (!g) return <p className="review-block">No boards are available for this queue.</p>;
  const guide = g.field_comparable && g.comp_sig && stats.comps?.[g.comp_sig];
  const matchingSet = g.tft_set && String(g.tft_set) === String(stats.tft_set);
  return <section className="review-stack" aria-label="Recent Games">
    <label className="review-picker">
      Match to Review
      <select value={selected} onChange={e => select(Number(e.target.value))}>
        {games.map((game, i) => <option key={i} value={i}>
          {[i === 0 ? "Latest" : "Game " + (i + 1), ordinal(game.placement), game.comp, timeAgo(game.played_at)].filter(Boolean).join(" · ")}
        </option>)}
      </select>
    </label>
    <div className="review-block review-board">
      <div>
        <div>
          <h3>{ordinal(g.placement)} · {g.comp || "Final Board"}</h3>
          <p>{[g.queue, g.tft_set && "Set " + g.tft_set, g.patch && (g.patch_source === "calendar" ? "Est. Patch " : "Patch ") + g.patch,
            timeAgo(g.played_at)].filter(Boolean).join(" · ")}</p>
        </div>
        {guide && onOpenComp && <button type="button" className="review-link" aria-haspopup="dialog"
          onClick={() => onOpenComp({ sig: g.comp_sig, name: stats.comp_names?.[g.comp_sig] || g.comp, initialLevel: g.level })}>
          Open Build Guide <ArrowUpRight size={15} aria-hidden />
        </button>}
      </div>
      <p>{[g.level > 0 && "Level " + g.level, Number.isFinite(g.gold) && g.gold + " gold left",
        Number.isFinite(g.board_value) && "Board value " + num(g.board_value)].filter(Boolean).join(" · ")}</p>
      {!!g.traits?.length && <div className="flex flex-wrap gap-1.5">
        {g.traits.map(t => <TraitBadge key={t.name} name={t.label || t.name} units={t.units}
          meta={(matchingSet && traitMeta[t.name]) || { name: t.label, icon: t.icon }}
          style={t.style} showName={false} size={17} plain={!matchingSet} />)}
      </div>}
      {!!g.units?.length && <div className="flex flex-wrap gap-x-2 gap-y-3">
        {g.units.map((u, i) => <BoardUnit key={i} unit={u} matchingSet={matchingSet} lookup={lookup} />)}
      </div>}
    </div>
    {g.coaching && <Practice tip={g.coaching} />}
  </section>;
}

function Report({ data, itemMeta, ...props }) {
  const { views } = data;
  // Review reports carry display names. Resolve them against this sample to
  // avoid choosing an older set's recipe with the same name.
  const lookup = useMemo(() => {
    const ids = new Map(Object.entries(props.stats.item_names || {}).map(([id, name]) => [name, id]));
    return name => {
      const id = ids.get(name) || (itemMeta?.[name] ? name : undefined);
      return { id, meta: itemMeta?.[id] };
    };
  }, [props.stats.item_names, itemMeta]);
  const [queue, select] = useState(views["1100"] ? "1100" : Object.keys(views)[0]);
  const [tab, open] = useState("coach");
  const view = views[queue];
  if (!view) return <p className="review-block" role="status">No recent matches found. Try the manual journal to log a game.</p>;
  // Use the server’s exact queue membership. Aggregates exclude non-solo
  // queues and may contain fewer boards than the complete lookup.
  const games = view.recent_indices
    ? view.recent_indices.map(i => data.recent[i]).filter(Boolean)
    : data.recent.filter(g => queue === "all"
      ? data.queues?.some(q => q.id === g.queue_id && q.lobby_comparable)
      : String(g.queue_id) === queue);
  const queueOptions = Object.entries(views).map(([id, v]) =>
    [id, (id === "all" ? "All Solo" : v.queue_label) + " · " + v.summary.games]);
  return <div className="review-stack">
    <Options label="Queue" options={queueOptions} value={queue} choose={select} />
    <Results key={"results-" + queue} data={data} view={view} />
    <Options label="Review Sections" options={[["coach", "Coaching"], ["matches", "Recent Games"], ["style", "Playstyle"]]}
      value={tab} choose={open} />
    {tab === "coach" && <Plan key={queue} view={view} latest={games[0]} lookup={view.field_games > 0 ? lookup : null} />}
    {tab === "matches" && <RecentGames key={queue} games={games} lookup={lookup} {...props} />}
    {tab === "style" && <section className="review-stack" aria-label="Playstyle">
      {!!view.axes?.length && <div className="review-stack review-block">
        {view.axes.map(a => <AxisBar key={a.id} axis={a} />)}
      </div>}
      {view.tags?.map(t => <div className="review-block review-style" key={t.id}>
        <strong style={{ color: TONE[t.tone] }}>{t.label}</strong>
        <p>{t.detail}</p>
        <small>{t.criteria}</small>
      </div>)}
      {!view.tags?.length && !view.axes?.length && <p className="review-block">There aren’t enough comparable games to show your playstyle.</p>}
    </section>}
    <p className="review-footnote">These are your final boards. They show how each game ended, but can’t tell us when you rolled or which items you passed up.</p>
  </div>;
}

function ServerReview({ apiBase, sliceId, stats, active, ...props }) {
  const [riotId, setRiotId] = useState("");
  const [platform, setPlatform] = useState("na1");
  const [lookup, setLookup] = useState(null);
  const [result, setResult] = useState(null);
  const [invalid, setInvalid] = useState(false);
  const sample = sliceId + ":" + stats.tft_set + ":" + stats.patch;
  const current = lookup && result?.lookup === lookup && result?.sample === sample;
  const loading = lookup && !current;

  // A draft, a changed account or a hidden tab must not trigger a lookup.
  // Only a submitted account can refresh against another ranked sample.
  useEffect(() => {
    if (!active || !lookup || current) return;
    const controller = new AbortController();
    const finish = payload => setResult({ lookup, sample, ...payload });
    const timeout = setTimeout(() => {
      controller.abort();
      finish({ error: "The lookup timed out. Try again or use the manual journal." });
    }, 150000);
    const params = new URLSearchParams({ riot_id: lookup.id, platform: lookup.platform, slice: sliceId });
    async function load() {
      try {
        const response = await fetch(apiBase + "/review?" + params, { signal: controller.signal, cache: "no-store" });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          const error = response.status === 429 ? "Too many lookups. Wait a few minutes before retrying."
            : "Couldn’t load your history. Check your Riot ID and region, or use the manual journal.";
          finish({ error });
          return;
        }
        const data = await response.json();
        if (controller.signal.aborted) return;
        if ((data.slice_id && data.slice_id !== sliceId) || (data.patch && stats.patch && data.patch !== stats.patch)) {
          finish({ error: "The review sample has changed. Refresh the ranked data before trying again." });
        } else if (data.views && Array.isArray(data.recent)) finish({ data });
        else finish({ error: "No match data returned. Try the manual journal." });
      } catch {
        if (!controller.signal.aborted) finish({ error: "Unable to reach Match Review. Try again or use the manual journal." });
      } finally { clearTimeout(timeout); }
    }
    load();
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [active, apiBase, lookup, current, sample, sliceId, stats.patch]);

  function reset() {
    setLookup(null);
    setResult(null);
    setInvalid(false);
  }

  function submit(e) {
    e.preventDefault();
    if (loading) return;
    const parts = riotId.split("#").map(s => s.trim());
    if (parts.length !== 2 || !parts.every(Boolean)) { setInvalid(true); return; }
    setLookup({ id: parts.join("#"), platform });
  }

  return <div className="review-api review-stack">
    <form className={"review-block review-lookup" + (current && result.data ? " has-report" : "")} onSubmit={submit}>
      {!(current && result.data) && <>
        <h2>Review Your Recent Games</h2>
        <p>Enter your own Riot ID to review up to 20 ranked games. You can also review other modes in the same match history.</p>
      </>}
      <div>
        <label>
          <Search size={16} aria-hidden />
          <input value={riotId} aria-label="Riot ID" placeholder="GameName#TAG" autoComplete="off"
            onChange={e => { reset(); setRiotId(e.target.value); }} />
        </label>
        <select value={platform} onChange={e => { reset(); setPlatform(e.target.value); }} aria-label="Riot Region">
          {PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {loading ? <button key="cancel" type="button" className="review-submit" onClick={reset}>
          <Loader2 size={15} className="animate-spin" />Cancel
        </button> : <button type="submit" className="review-submit">Review</button>}
      </div>
      {loading && <p role="status">Reading your recent matches…</p>}
      {(invalid || (current && result.error)) && <p role="alert">
        {invalid ? "Enter your Riot ID as GameName#TAG." : result.error}
      </p>}
    </form>
    {current && result.data && <Report data={result.data} stats={stats} {...props} />}
  </div>;
}

export default function Review({ staticMode, stats, traitMeta = {}, itemMeta, championMeta, onOpenComp, ...source }) {
  const [mode, choose] = useState("riot");
  const journal = <LocalReview key={stats?.tft_set} {...{ stats, itemMeta, championMeta, traitMeta, onOpenComp }} />;
  if (staticMode) return journal;
  return <>
    <Options label="Review Source" options={[["riot", "Riot Lookup"], ["manual", "Manual Journal"]]}
      value={mode} choose={choose} />
    <div hidden={mode !== "riot"}>
      <ServerReview active={mode === "riot"} {...source} {...{ stats, itemMeta, traitMeta, onOpenComp }} />
    </div>
    <div hidden={mode !== "manual"}>{journal}</div>
  </>;
}
