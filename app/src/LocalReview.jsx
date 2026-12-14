import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleCheck, History, LockKeyhole, Pencil, Plus, Search, Trash2, Trophy, X } from "lucide-react";
import { ChampionIcon, carryIdFromSig } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import Dialog from "./Dialog.jsx";
import "./local-review.css";
import MatchDetails from "./MatchDetails.jsx";
import PostGameCoach, { Practice, PracticeCheck } from "./PostGameCoach.jsx";
import { cleanDetails, ordinal, practiceRun, readGames } from "./reviewCoach.js";
import { lineupProfile, lineupUnits, matchesSearch } from "./compRanking.js";
import { carryOf } from "./boardAdvice.js";

const PLACES = [1, 2, 3, 4, 5, 6, 7, 8];
const formatDay = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
function loadJournal(key) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? "[]");
    return { games: readGames(rows), temporary: false };
  } catch {
    return { games: [], temporary: true };
  }
}

function summarize(games) {
  const n = games.length;
  const counts = PLACES.map((place) => games.filter((g) => g.place === place).length);
  return {
    n, counts,
    avg: n ? (games.reduce((sum, g) => sum + g.place, 0) / n).toFixed(2) : "—",
    top4: n ? Math.round(100 * games.filter((g) => g.place <= 4).length / n) + "%" : "—",
  };
}

function CompName({ comp, note, inButton = false }) {
  const unitId = carryIdFromSig(comp.sig);
  const name = comp.carry || comp.name.replace(/^\d+ /, "");
  const portrait = <ChampionIcon key={comp.sig} unitId={inButton ? unitId : undefined}
                                 src={comp.icon} name={name} size={32} className="!rounded-md" />;
  return (
    <div className="journal-name">
      {inButton ? portrait : (
        <ChampionButton unitId={unitId} name={name} className="!min-h-0 !w-auto">{portrait}</ChampionButton>
      )}
      <div><strong>{comp.name}</strong>{note && <small>{note}</small>}</div>
    </div>
  );
}

function MatchForm({ comps, editing, initiallyOpen, stats, itemMeta, championMeta, run, onCancel, onSave }) {
  const [query, setQuery] = useState("");
  const [sig, setSig] = useState(editing?.sig);
  const [place, setPlace] = useState(editing?.place);
  const [details, setDetails] = useState(editing?.details || {});
  const [answer, setAnswer] = useState(editing?.check);
  const done = run && answer?.start === run.start ? answer.done : undefined;
  const previous = useRef(editing?.sig);
  const ask = run && (editing?.check?.start === run.start ||
    (run.entries.length < 3 && (!editing || editing.at > run.start)));
  const search = useRef(null);
  const radio = useRef(null);
  const term = query.trim();
  const choices = [...comps.values()].filter((c) => matchesSearch(c.name, term));
  const chosen = comps.get(sig) || (editing?.sig === sig && editing);

  function choose(sig) {
    if (previous.current && previous.current !== sig &&
        (carryIdFromSig(previous.current) !== carryIdFromSig(sig) || !carryIdFromSig(sig))) {
      setDetails(({ items, stars, ...rest }) => rest);
    }
    previous.current = sig;
    setSig(sig);
    radio.current?.focus();
  }

  function submit(e) {
    e.preventDefault();
    if (!chosen || !place) return;
    const check = ask ? (done == null ? undefined : { start: run.start, kind: run.kind, done }) : editing?.check;
    onSave({ ...editing, sig, name: chosen.name, place, at: editing?.at || Date.now(),
      patch: editing ? editing.patch : stats.patch, details: cleanDetails(details), check });
  }

  return (
    <form className="journal-panel journal-form" onSubmit={submit}>
      <div className="journal-heading">
        <h2>{editing ? "Edit Match" : "Log a Match"}</h2>
        {editing && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
      <label htmlFor={chosen ? "journal-change" : "journal-search"}>Team Comp</label>
      {chosen ? (
        <div className="journal-picked">
          <CompName comp={chosen} note={chosen.avg ? `Ranked Avg. ${chosen.avg}` : "No Ranked Sample"} />
          <button type="button" id="journal-change" aria-label="Change Comp" onClick={() => {
            setSig(null);
            setQuery("");
            requestAnimationFrame(() => search.current?.focus());
          }}><X size={17} /></button>
        </div>
      ) : <>
        <div className="journal-search">
          <Search size={16} />
          <input type="search" ref={search} id="journal-search" placeholder="Search Comps or Carries"
                 value={query} onChange={(e) => setQuery(e.target.value)}
                 onKeyDown={(e) => {
                   if (e.key === "Enter" && choices.length) {
                     e.preventDefault();
                     choose(choices[0].sig);
                   }
                 }} />
        </div>
        <div className="journal-list scroll-thin" key={term}>
          {choices.map((c) => (
            <button type="button" key={c.sig} onClick={() => choose(c.sig)}
                    aria-label={`Choose ${c.name}`}>
              <CompName comp={c} inButton />
              <small>{c.avg && `${c.avg} Avg.`}</small>
            </button>
          ))}
          {!choices.length && <p role="status">{comps.size
            ? "No matches. Try another name or change your ranked sample."
            : "No comps available. Try a different ranked sample."}</p>}
        </div>
      </>}
      <fieldset>
        <legend>Final Placement</legend>
        <div className="journal-places">
          {PLACES.map((n) => (
            <label key={n}>
              <input type="radio" name="placement" checked={place === n}
                     ref={n === (place || 1) ? radio : null} aria-label={ordinal(n)} onChange={() => setPlace(n)} />
              <span>{n}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {chosen && <MatchDetails comp={chosen} onChange={setDetails}
        {...{ stats, itemMeta, championMeta, details, initiallyOpen }} />}
      {ask && <PracticeCheck run={run} value={done} onChange={done => setAnswer({ start: run.start, done })} />}
      <button className="journal-submit" disabled={!chosen || !place}>
        {editing ? <Check size={17} /> : <Plus size={17} />}
        {editing ? "Save Changes" : "Add Match"}
      </button>
    </form>
  );
}

function Summary({ games, selectedPlace }) {
  const { avg, n, counts, top4 } = summarize(games);
  const peak = Math.max(1, ...counts);
  return (
    <section className="journal-panel journal-summary" aria-label="Your Results">
      <dl aria-live="polite">
        <div><dt>Games</dt><dd>{n}</dd></div>
        <div><dt>Avg. Place</dt><dd>{avg}</dd></div>
        <div><dt>Top 4</dt><dd>{top4}</dd></div>
        <div><dt>Wins</dt><dd>{counts[0]}</dd></div>
      </dl>
      {n > 0 && <>
        <ol className="journal-chart" aria-label="Placements">
          {counts.map((count, i) => <li key={i} aria-current={i + 1 === selectedPlace || undefined}
            aria-label={`${ordinal(i + 1)} place, ${count} ${count === 1 ? "game" : "games"}`}
            style={{ "--share": count / peak }}>
            <strong>{count || ""}</strong>
            <span />
            <b>{ordinal(i + 1)}</b>
          </li>)}
        </ol>
        {n < 5 && <p>Small sample. A few more matches will give a clearer picture.</p>}
      </>}
    </section>
  );
}

function CompResults({ games, comps }) {
  // Only compare like with like. Missing comps still count towards personal totals.
  const groups = new Map();
  for (const game of games) {
    if (!groups.has(game.sig)) groups.set(game.sig, []);
    groups.get(game.sig).push(game);
  }
  return (
    <div className="journal-groups">
      <p>Average placement for each comp against the selected ranked sample. Lower is better.</p>
      <div><span>Comp</span><span>You</span><span>Ranked</span></div>
      {[...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([sig, rows]) => {
        const comp = comps.get(sig);
        const { n, avg } = summarize(rows);
        return (
          <div key={sig}>
            <CompName comp={comp || rows[0]}
                      note={`${n} ${n === 1 ? "Game" : "Games"}${n < 5 ? " · Small Sample" : ""}`} />
            <strong>{avg}</strong>
            <div>{comp?.avg || "N/A"}<small>{comp?.avg ? `${comp.n.toLocaleString()} Boards` : "No Sample"}</small></div>
          </div>
        );
      })}
    </div>
  );
}

export default function LocalReview({ stats, itemMeta = {}, championMeta = {}, onOpenComp }) {
  const key = `hexcall:journal:${stats?.tft_set ?? "demo"}`;
  const [{ games, temporary }, setJournal] = useState(() => loadJournal(key));
  const [editing, setEditing] = useState(null);
  const [byComp, setByComp] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(null);
  const form = useRef(null);
  const coach = useRef(null);
  const [initiallyOpen, setOpen] = useState(false);
  const [selected, select] = useState(null);
  const game = games.find(g => g.at === selected) || games[0];
  const run = practiceRun(games);
  const comps = useMemo(() => new Map(Object.entries(stats?.comps || {})
    .sort(([, a], [, b]) => b.n - a.n)
    .map(([sig, c]) => [sig, {
      ...c, sig, name: stats.comp_names?.[sig] || sig,
      board: lineupUnits(c, championMeta, itemMeta), profile: lineupProfile(c, championMeta),
      icon: stats.champion_icons?.[carryIdFromSig(sig)],
      carry: stats.champion_names?.[carryOf(c) || carryIdFromSig(sig)],
      avg: c.n > 0 && Number.isFinite(c.avg_placement) ? c.avg_placement.toFixed(2) : null,
      n: c.n,
    }])), [stats, championMeta, itemMeta]);

  // A second tab might have added or deleted matches since this view opened.
  useEffect(() => {
    function sync(event) {
      if (event.key !== key && event.key !== null) return;
      setJournal(loadJournal(key));
      select(null);
      setEditing(null);
      setPending(null);
      setNotice("History updated in another tab.");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  function update(next, message, keepDraft = false) {
    let temporary = false;
    try {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      temporary = true;
    }
    setJournal({ games: next, temporary });
    setPending(null);
    setEditing(keepDraft ? next.find(g => g.at === editing?.at) || null : null);
    setByComp(false);
    setNotice(message);
  }

  function reveal(ref) {
    requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll: true });
      const tall = ref.current?.offsetHeight > window.innerHeight - 170;
      ref.current?.scrollIntoView({ block: tall ? "start" : "nearest" });
    });
  }

  function review(match) {
    select(match.at);
    reveal(coach);
  }

  function edit(match, open = false) {
    setOpen(open);
    setEditing(match);
    setNotice("");
    reveal(form);
  }

  function start(kind) {
    if (run) return;
    const goal = { start: Date.now(), kind };
    update(games.map(g => g === game ? { ...g, goal } : g), "Practice started.", true);
    reveal(form);
  }

  function end() {
    update(games.map(g => g.goal ? { ...g, goal: undefined } : g), "Practice ended.", true);
  }

  function save(game) {
    const next = editing ? games.map((g) => g === editing ? game : g) : [game, ...games];
    update(next, `${editing ? "Updated" : "Added"} ${game.name} · ${ordinal(game.place)}`);
    review(game);
  }

  return (
    <div className="journal">
      <div ref={form} className="journal-entry" tabIndex={-1}>
        {run && <Practice run={run} end={end} />}
        <MatchForm key={editing ? editing.at + "-" + initiallyOpen : games.length}
                   {...{ run, comps, stats, itemMeta, championMeta, editing, initiallyOpen: !!editing && initiallyOpen }}
                   onCancel={() => setEditing(null)} onSave={save} />
        <p className="journal-local" role="status" data-warning={temporary || undefined}>
          <LockKeyhole size={14} />
          {temporary ? "Browser storage unavailable. Changes may be lost when you leave this page."
            : "Manual entries stay in this browser. No Riot account needed."}
        </p>
        <p className="journal-notice" role="status">
          {notice && <span key={notice}><CircleCheck size={14} aria-hidden />{notice}</span>}
        </p>
      </div>
      <div className="journal-results">
        {game && <div ref={coach} className="pg-anchor" tabIndex={-1}>
          <PostGameCoach {...{ game, games, comps, stats, itemMeta, championMeta, run, start, edit, onOpenComp }}
            latest={() => review(games[0])} />
        </div>}
        <Summary games={games} selectedPlace={game?.place} />
        <section className="journal-panel journal-history" aria-label="Match Journal">
          <div className="journal-heading">
            <button aria-pressed={!byComp} onClick={() => setByComp(false)}><History size={16} />History</button>
            <button aria-pressed={byComp} onClick={() => setByComp(true)}>By Comp</button>
            {games.length > 0 && <button className="journal-clear" onClick={() => setPending("all")}>Clear All</button>}
          </div>
          {games.length === 0 ? (
            <div className="journal-empty">
              <Trophy size={32} />
              <h2>Get Your First Coaching Tip</h2>
              <p>Log a comp and placement to get a next-game focus. Add carry items or mark a contested game to explore a backup comp.</p>
            </div>
          ) : byComp ? <CompResults games={games} comps={comps} /> : (
            <ol className="journal-rows scroll-thin">
              {games.map((g) => {
                const comp = comps.get(g.sig);
                return (
                  <li key={g.at} data-selected={g === game || undefined}>
                    <span data-place={g.place}>{ordinal(g.place)}</span>
                    <button className="pg-select" aria-label={"Review " + g.name} aria-pressed={g === game}
                      onClick={() => review(g)}>
                      <CompName inButton comp={comp || g} note={formatDay.format(g.at) + " · "
                        + (comp?.avg ? "Ranked Avg. " + comp.avg : "No Ranked Sample")} />
                    </button>
                    <button aria-label={`Edit ${g.name}`} onClick={() => edit(g)}><Pencil size={15} /></button>
                    <button aria-label={`Delete ${g.name}`} onClick={() => setPending(g)}><Trash2 size={15} /></button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
      {pending && (
        <Dialog title={pending === "all" ? "Clear Match History?" : "Delete Match?"}
                onClose={() => setPending(null)}>
          <p>{pending === "all"
            ? "This permanently removes all matches logged for this set in this browser."
            : `This removes your ${ordinal(pending.place)} place finish with ${pending.name}.${pending.goal ? " This also ends the practice goal you started here." : ""}`}</p>
          <div className="journal-confirm">
            <button onClick={() => setPending(null)}>Cancel</button>
            <button onClick={() => pending === "all" ? update([], "History cleared.")
              : update(games.filter((g) => g !== pending), "Match deleted.")}>
              {pending === "all" ? "Delete All Matches" : "Delete Match"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
