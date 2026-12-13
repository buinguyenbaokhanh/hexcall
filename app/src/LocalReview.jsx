import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, History, LockKeyhole, Pencil, Plus, Search, Trash2, Trophy, X } from "lucide-react";
import { ChampionIcon, carryIdFromSig } from "./icons.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import Dialog from "./Dialog.jsx";
import "./local-review.css";

const PLACES = [1, 2, 3, 4, 5, 6, 7, 8];
const formatDay = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const normalize = (s) => s.toLowerCase().replace(/['’]/g, "").trim();
const ordinal = (n) => n + (["", "st", "nd", "rd"][n] || "th");

function loadJournal(key) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? "[]");
    return {
      games: rows.filter((g) => g && typeof g.sig === "string" && typeof g.name === "string"
        && PLACES.includes(g.place) && Number.isSafeInteger(g.at) && g.at > 0 && g.at < 8.64e15),
      temporary: false,
    };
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

function MatchForm({ comps, editing, onCancel, onSave }) {
  const [query, setQuery] = useState("");
  const [sig, setSig] = useState(editing?.sig);
  const [place, setPlace] = useState(editing?.place);
  const search = useRef(null);
  const radio = useRef(null);
  const term = normalize(query);
  const choices = [...comps.values()].filter((c) => normalize(c.name).includes(term));
  const chosen = comps.get(sig) || (editing?.sig === sig && editing);

  function choose(sig) {
    setSig(sig);
    radio.current?.focus();
  }

  function submit(e) {
    e.preventDefault();
    if (!chosen || !place) return;
    onSave({ sig, name: chosen.name, place, at: editing?.at || Date.now() });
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
      <button className="journal-submit" disabled={!chosen || !place}>
        {editing ? <Check size={17} /> : <Plus size={17} />}
        {editing ? "Save Changes" : "Add Match"}
      </button>
    </form>
  );
}

function Summary({ games }) {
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
          {counts.map((count, i) => <li key={i} aria-label={`${ordinal(i + 1)} place, ${count} games`}>
            <strong>{count || ""}</strong>
            <span style={{ height: 2 + (count / peak) * 48 }} />
            {ordinal(i + 1)}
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

export default function LocalReview({ stats }) {
  const key = `hexcall:journal:${stats?.tft_set ?? "demo"}`;
  const [{ games, temporary }, setJournal] = useState(() => loadJournal(key));
  const [editing, setEditing] = useState(null);
  const [byComp, setByComp] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(null);
  const form = useRef(null);
  const comps = useMemo(() => new Map(Object.entries(stats?.comps || {})
    .sort(([, a], [, b]) => b.n - a.n)
    .map(([sig, c]) => [sig, {
      sig, name: stats.comp_names?.[sig] || sig,
      icon: stats.champion_icons?.[carryIdFromSig(sig)],
      carry: stats.champion_names?.[carryIdFromSig(sig)],
      avg: c.n > 0 && Number.isFinite(c.avg_placement) ? c.avg_placement.toFixed(2) : null,
      n: c.n,
    }])), [stats]);

  // A second tab might have added or deleted matches since this view opened.
  useEffect(() => {
    function sync(event) {
      if (event.key !== key && event.key !== null) return;
      setJournal(loadJournal(key));
      setEditing(null);
      setPending(null);
      setNotice("History updated in another tab.");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  function update(next, message) {
    let temporary = false;
    try {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      temporary = true;
    }
    setJournal({ games: next, temporary });
    setPending(null);
    setEditing(null);
    setByComp(false);
    setNotice(message);
  }

  function save(game) {
    const next = editing ? games.map((g) => g === editing ? game : g) : [game, ...games];
    update(next, `${editing ? "Updated" : "Added"} ${game.name} · ${ordinal(game.place)}`);
  }

  return (
    <div className="journal">
      <div ref={form} className="journal-entry" tabIndex={-1}>
        <MatchForm key={editing?.at ?? games.length} comps={comps} editing={editing}
                   onCancel={() => setEditing(null)} onSave={save} />
        <p className="journal-local" role="status" data-warning={temporary || undefined}>
          <LockKeyhole size={14} />
          {temporary ? "Browser storage unavailable. Changes may be lost when you leave this page."
            : "Manual entries stay in this browser. No Riot account needed."}
        </p>
        <p className="journal-notice" role="status">{notice}</p>
      </div>
      <div className="journal-results">
        <Summary games={games} />
        <section className="journal-panel journal-history" aria-label="Match Journal">
          <div className="journal-heading">
            <button aria-pressed={!byComp} onClick={() => setByComp(false)}><History size={16} />History</button>
            <button aria-pressed={byComp} onClick={() => setByComp(true)}>By Comp</button>
            {games.length > 0 && <button className="journal-clear" onClick={() => setPending("all")}>Clear All</button>}
          </div>
          {games.length === 0 ? (
            <div className="journal-empty">
              <Trophy size={32} />
              <h2>Log Your First Match</h2>
              <p>Choose a comp and your final placement to compare your results with ranked boards.</p>
            </div>
          ) : byComp ? <CompResults games={games} comps={comps} /> : (
            <ol className="journal-rows scroll-thin">
              {games.map((g) => {
                const comp = comps.get(g.sig);
                return (
                  <li key={g.at}>
                    <span data-place={g.place}>{ordinal(g.place)}</span>
                    <CompName comp={comp || g} note={`${formatDay.format(g.at)} · ${comp?.avg ? "Ranked Avg. " + comp.avg : "No Ranked Sample"}`} />
                    <button aria-label={`Edit ${g.name}`} onClick={() => {
                      setEditing(g);
                      setNotice("");
                      form.current.focus({ preventScroll: true });
                      form.current.scrollIntoView({ block: "nearest" });
                    }}><Pencil size={15} /></button>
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
            : `This removes your ${ordinal(pending.place)} place finish with ${pending.name}.`}</p>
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
