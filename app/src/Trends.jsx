import ActionButton from "./ActionButton.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { EntryHover } from "./Pairings.jsx";
import { num, pct } from "./table.jsx";
import "./trends.css";

const COLORS = [
  "#66dfb7", "#ffd083", "#69afff", "#ba8bff", "#ff8796",
  "#46d1ed", "#ed83bf", "#a2e674", "#ff9c61", "#8a97ff",
];
const KINDS = { units: "Units", items: "Items", traits: "Traits", comps: "Comps" };
const METRICS = { place: "Avg. Place", win: "Win Rate", top4: "Top 4", rate: "Play Rate" };
const DAY = 86400000;
const date = (d, full = false) => new Date(d).toLocaleDateString("en-US", {
  timeZone: "UTC", month: "short", day: "numeric", year: full ? "numeric" : undefined,
});
const short = (id) => id.replace(/^(?:TFT\d*|DA)_\d*_?/, "").replace(/\d+$/, "")
  .replace(/([a-z])([A-Z])/g, "$1 $2");

// A missing daily observation is a break in the line, never a zero or an
// interpolated result. Real date spacing also exposes missing whole days.
function LineChart({ rows, days, metric, patches, focus, index, inspect, format }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(700);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const left = 53, right = width - 24, bottom = width < 550 ? 204 : 276;
  const start = Date.parse(days[0]), end = Date.parse(days.at(-1));
  const x = (d) => left + (right - left) * (Date.parse(d) - start) / (end - start || DAY);
  const values = rows.flatMap((r) => r.points.map((p) => p[metric]));
  const min = Math.min(...values), max = Math.max(...values);
  const place = metric === "place";
  const pad = Math.max((max - min) * .1, place ? .05 : .005);
  const low = Math.max(place ? 1 : 0, min - pad), high = Math.min(place ? 8 : 1, max + pad);
  const y = (v) => 20 + (bottom - 20) * (place ? v - low : high - v) / (high - low);
  const labels = [days[0]];
  for (const d of days.slice(1, -1)) {
    if (x(d) - x(labels.at(-1)) >= 52 && right - x(d) >= 52) labels.push(d);
  }
  labels.push(days.at(-1));

  function pickDay(e) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const distance = (i) => Math.abs(px - x(days[i]));
    inspect(days.reduce((best, _, i) => distance(i) < distance(best) ? i : best, 0));
  }

  return (
    <svg ref={ref} width="100%" height={bottom + 32} role="img" onClick={pickDay}
         aria-label={`${METRICS[metric]} by date. Use the day selector below for exact values.`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const tick = low + (high - low) * i / 4;
        return <g key={i}>
          <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
          <text x={left - 8} y={y(tick) + 4} textAnchor="end">{format(tick)}</text>
        </g>;
      })}
      {labels.map((d) => <text key={d} x={x(d)} y={bottom + 22} textAnchor="middle">{date(d)}</text>)}
      {days.map((d, i) => {
        const previous = patches[days[i - 1]];
        if (!previous || !patches[d] || patches[d] === previous) return null;
        const boundary = (x(d) + x(days[i - 1])) / 2;
        return <line key={d} x1={boundary} x2={boundary} y1="20" y2={bottom}
                     stroke="var(--accent)" strokeDasharray="3 4" />;
      })}
      <line x1={x(days[index])} x2={x(days[index])} y1="12" y2={bottom} stroke="var(--dim)" />
      {rows.map(({ id, points, color }) => {
        const path = points.map((p, i) => {
          const gap = !i || Date.parse(p.d) - Date.parse(points[i - 1].d) !== DAY;
          return `${gap ? "M" : "L"}${x(p.d)},${y(p[metric])}`;
        }).join(" ");
        return (
          <g key={id} opacity={focus && focus !== id ? .12 : 1}>
            <path d={path} stroke={color} strokeWidth={focus === id ? 2.8 : 1.75} fill="none" strokeLinejoin="round" />
            {points.map((p) => <circle key={p.d} cx={x(p.d)} cy={y(p[metric])} fill={color}
                                      r={p.d === days[index] ? 4 : focus === id ? 3 : 1.6} />)}
          </g>
        );
      })}
    </svg>
  );
}

export default function Trends({ stats, apiBase, staticMode, sliceId, traitMeta = {}, itemMeta = {} }) {
  const [feed, setFeed] = useState({});
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState("units");
  const [metric, setMetric] = useState("place");
  const [topN, setTopN] = useState(5);
  const [selected, setSelected] = useState(null);
  const [day, setDay] = useState(null);
  const url = staticMode ? `${apiBase}/trends-${sliceId}.json` : `${apiBase}/trends/${sliceId}`;
  const request = `${url}?v=${stats.generated_at || ""}`;
  const current = feed.request === request && feed.attempt === attempt;
  const data = current ? feed.data : null;

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let active = true;
    setSelected(null);
    setDay(null);
    fetch(request, { signal: controller.signal, cache: "no-cache" })
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then((result) => {
        if (result.slice_id && result.slice_id !== sliceId) throw Error("Wrong sample");
        if (active) setFeed({ request, attempt, data: result });
      })
      .catch(() => { if (active) setFeed({ request, attempt, failed: true }); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [request, attempt, sliceId]);

  const days = data?.days || [];
  const last = days.at(-1);
  const rows = useMemo(() => {
    function name(id) {
      if (kind === "units") return stats.champion_names?.[id] || short(id);
      if (kind === "items") return stats.item_names?.[id] || short(id);
      if (kind === "traits") return traitMeta[id]?.name || stats.trait_names?.[id] || short(id);
      const [trait, carry] = id.split(" :: ");
      return stats.comp_names?.[id] || [traitMeta[trait]?.name || short(trait),
        carry && (stats.champion_names?.[carry] || short(carry))].filter(Boolean).join(" ");
    }
    // Rank on ONE common date. All keeps intermittent series available,
    // with a dash if the inspected date lacks a published observation.
    return Object.entries(data?.series?.[kind] || {})
      .map(([id, points]) => ({ id, points, name: name(id), value: points.find((p) => p.d === last)?.[metric] }))
      .filter((r) => !topN || r.value != null)
      .sort((a, b) => a.value == null || b.value == null
        ? Number(a.value == null) - Number(b.value == null)
        : metric === "place" ? a.value - b.value : b.value - a.value)
      .slice(0, topN || Infinity)
      .map((r, i) => ({ ...r, color: COLORS[i % COLORS.length] }));
  }, [data, kind, metric, topN, last, stats, traitMeta]);

  if (!current) return <p className="feed-loading" role="status"><RefreshCw size={17} className="animate-spin" />Loading trends…</p>;
  if (feed.failed || days.length < 2) return (
    <p className="feed-message" role="status">
      {feed.failed ? "Trend history couldn’t load." : "This sample needs at least two match days to show trends."}
      <button onClick={() => setAttempt((n) => n + 1)}>Retry</button>
    </p>
  );

  const index = days.includes(day) ? days.indexOf(day) : days.length - 1;
  const inspect = (i) => setDay(days[i]);
  const patch = data.day_patches?.[days[index]];
  const stale = Date.now() - Date.parse(last) >= 7 * DAY;
  const format = (value) => metric === "place" ? value.toFixed(2) : pct(value);
  const caption = {
    place: "Better finishes appear higher, closer to 1st",
    rate: "Share of boards in the sample",
    win: "Share of finishes in 1st place",
    top4: "Share of finishes in the top four",
  };
  return (
    <section className="trends">
      <header>
        <h2 className="section-title">{date(days[0], true)} – {date(last, true)}</h2>
        {stale && <strong>Historical</strong>}
        <span>{num(days.reduce((total, d) => total + data.day_samples[d], 0))} Boards · {days.length} Match Days</span>
      </header>
      <div className="trend-filters">
        <div>
          {Object.entries(KINDS).map(([id, label]) => (
            <button key={id} aria-pressed={kind === id} onClick={() => { setKind(id); setSelected(null); }}>{label}</button>
          ))}
        </div>
        <select aria-label="Trend Metric" value={metric} onChange={(e) => { setMetric(e.target.value); setSelected(null); }}>
          {Object.entries(METRICS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Series Shown" value={topN} onChange={(e) => { setTopN(Number(e.target.value)); setSelected(null); }}>
          {[5, 10, 25, 0].map((n) => <option key={n} value={n}>{n ? `Top ${n}` : "All"}</option>)}
        </select>
      </div>
      {!rows.length ? <p role="status">{topN ? `No results on ${date(last)}. Select All to see earlier dates.` : "No results for this category."}</p> : <>
        <div className="trend-plot">
          <p>{METRICS[metric]} · {caption[metric]}</p>
          <LineChart {...{ rows, days, metric, index, inspect, format }} focus={selected} patches={data.day_patches || {}} />
          <div className="trend-day">
            <ActionButton className="icon-btn" aria-label="Previous Match Day" disabled={!index}
                    onClick={() => inspect(index - 1)}><ChevronLeft size={18} /></ActionButton>
            <label><CalendarDays size={15} />
              <select aria-label="Inspect Match Day" value={days[index]} onChange={(e) => setDay(e.target.value)}>
                {days.map((d) => <option key={d} value={d}>{date(d, true)}</option>)}
              </select>
            </label>
            <ActionButton className="icon-btn" aria-label="Next Match Day" disabled={index === days.length - 1}
                    onClick={() => inspect(index + 1)}><ChevronRight size={18} /></ActionButton>
            <span aria-live="polite">{num(data.day_samples[days[index]])} Boards · {patch ? `Patch ${patch}` : "Patch Unavailable"}</span>
          </div>
        </div>
        <p>Ranked by {METRICS[metric].toLowerCase()} on {date(last)}. {index !== days.length - 1 && `Showing values for ${date(days[index])}. `}
          Select a name to highlight its line.</p>
        <div className="trend-legend">
          {rows.map((r) => {
            const point = r.points.find((p) => p.d === days[index]);
            return (
              <button key={r.id} aria-pressed={selected === r.id} style={{ "--series": r.color }}
                      onClick={() => setSelected(selected === r.id ? null : r.id)}>
                {kind === "units" && <ChampionIcon unitId={r.id} src={stats.champion_icons?.[r.id]} name={r.name} size={26} />}
                {kind === "items" && <ItemIcon src={stats.item_icons?.[r.id]} name={r.name} size={26} meta={itemMeta[r.id]} />}
                {kind === "traits" ? <EntryHover kind="traits" id={r.id} name={r.name} tap={false}>{r.name}</EntryHover>
                  : <span>{r.name}</span>}
                <strong>{point ? format(point[metric]) : "—"}<small>{point ? `${num(point.n)} Boards` : "No Sample"}</small></strong>
              </button>
            );
          })}
        </div>
        <p>Dates use UTC. Gaps indicate insufficient data. The latest day may be incomplete.</p>
      </>}
    </section>
  );
}
