import React, { useEffect, useRef, useState } from "react";
import { useReturning } from "./browse.jsx";
import Dialog from "./Dialog.jsx";
import {
  Bookmark, BookOpen, ChevronDown, Gem, History, LayoutGrid, Gamepad2, RefreshCw, Shield, Sparkles,
  Swords, TrendingUp, Users, Zap,
} from "lucide-react";

const play = [
  { id: "comps", title: "Team Comps", short: "Comps", Icon: Swords,
    description: "Explore ranked boards, their carries, and the items that tie them together." },
  { id: "advisor", title: "Build Advisor", short: "Advisor", Icon: Sparkles,
    description: "Compare recipes, item holders and team comps from one inventory." },
  { id: "saved", title: "Saved Comps", short: "Saved", Icon: Bookmark,
    description: "Revisit your bookmarked comps in this ranked sample." },
];
const database = [
  { id: "champions", title: "Champion Tier List", navLabel: "Champions", Icon: Users,
    description: "Compare unit placements, traits, and item builds." },
  { id: "items", title: "Item Tier List", navLabel: "Items", Icon: Gem,
    description: "Find strong item holders and the components for each recipe." },
  { id: "traits", title: "Trait Breakpoints", navLabel: "Traits", Icon: Shield,
    description: "Compare each synergy across its active levels." },
  { id: "augments", title: "Augment Library", navLabel: "Augments", Icon: Zap,
    description: "Search augment effects and find related champions and traits." },
];
const insights = [
  { id: "trends", title: "Meta Trends", short: "Trends", Icon: TrendingUp,
    description: "Track placements and play rates across match days." },
  { id: "review", title: "Match Review", short: "Review", Icon: History,
    description: "Look up your games and compare your boards with the ranked sample." },
];
export const groups = [
  { label: "Play", pages: play },
  { label: "Database", pages: database },
  { label: "Insights", pages: insights },
];

const pages = new Map(groups.flatMap((group) =>
  group.pages.map((page) => [page.id, { ...page, group: group.label }])));
export const pageFor = (id) => pages.get(id);
// Keep the four most-used links in thumb reach, independent of desktop grouping.
const main = ["comps", "advisor", "items", "champions"].map(pageFor);
const more = [...pages.values()].filter(page => !main.includes(page));
export const currentPage = () => {
  const id = window.location.hash.slice(2).split("?")[0];
  // Keep old item-planner bookmarks usable after the two tools merged.
  if (id === "planner") return "advisor";
  return pages.has(id) ? id : "comps";
};

export function advisorLink(sig) {
  return sig ? "#/advisor?" + new URLSearchParams({ compare: sig }) : "#/advisor";
}

export function pageLink(id, query) {
  return `#/${id}${query == null ? "" : "?" + new URLSearchParams({ q: query })}`;
}

// Preserve the deployment path, but leave local filters and tracking parameters behind.
export function compLink(sig, sliceId) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.hash = "/comps?" + new URLSearchParams({ comp: sig, slice: sliceId });
  return url.href;
}

export function navigate(id, query) {
  if (!pages.has(id)) return;
  const hash = pageLink(id, query);
  if (hash !== window.location.hash) window.location.hash = hash;
  else window.dispatchEvent(new Event("hashchange"));
}

function routeParams() {
  const start = window.location.hash.indexOf("?");
  return new URLSearchParams(start < 0 ? "" : window.location.hash.slice(start + 1));
}

export function sharedComp() {
  if (!window.location.hash.startsWith("#/comps?")) return null;
  const params = routeParams();
  if (!params.has("comp")) return null;
  return { sig: params.get("comp"), sliceId: params.get("slice") };
}

export function clearCompLink() {
  if (!sharedComp()) return;
  const params = routeParams();
  params.delete("comp");
  params.delete("slice");
  window.history.replaceState(window.history.state, "", "#/comps" + (params.size ? "?" + params : ""));
}

function routeQuery() {
  return routeParams().get("q");
}

// A selected search result creates a history entry. Editing the text updates
// that entry in place so Back returns to the previous page in a single step.
export function usePageQuery(page, onLinkedSearch) {
  const [query, setQuery] = useState(() => routeQuery() || "");
  const returning = useReturning();
  // New links start with open filters. A restored list already has the
  // filters the player used with that query.
  const resetFilters = useRef(onLinkedSearch);
  useEffect(() => {
    if (!returning && routeQuery() !== null) resetFilters.current?.();
  }, [returning]);
  function edit(text) {
    setQuery(text);
    window.history.replaceState(window.history.state, "", pageLink(page, text || null));
  }
  return [query, edit];
}

function Destination({ page, active, link, onChoose, count, savedCount }) {
  const { id, Icon, title, navLabel, short } = page;
  const label = navLabel || title;
  const target = link(id);
  const advisor = id === "advisor";
  const detail = count ? count + (count === 1 ? " Item Selected" : " Items Selected") : "Plan With Items";
  return <a href={target.href} className="nav-destination" data-page={id}
      aria-current={active === id ? "page" : undefined} aria-label={label}
      aria-description={advisor ? detail : id === "saved" ? savedCount + " bookmarked this set" : undefined}
      title={advisor ? label + " · " + detail : label}
      onClick={event => { target.onClick(event); onChoose?.(); }}>
    <span className="nav-symbol"><Icon size={19} aria-hidden />
      {advisor && !!count && <b aria-hidden>{count > 99 ? "99+" : count}</b>}
    </span>
    <span className="nav-name">{label}{advisor && <small>{detail}</small>}</span>
    {id === "saved" && savedCount > 0 && <span className="nav-count" aria-hidden>{savedCount}</span>}
    <span className="nav-short">{short || label}</span>
  </a>;
}

export default function Navigation({ active, link, count, savedCount, onInfo, ranked, onRanked, onRefresh, busy }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 901px)");
    function close() { setOpen(false); }
    window.addEventListener("hashchange", close);
    desktop.addEventListener("change", close);
    return () => {
      window.removeEventListener("hashchange", close);
      desktop.removeEventListener("change", close);
    };
  }, [open]);
  const guide = <button className="nav-guide" aria-label="How It Works" title="How It Works"
      onClick={() => { setOpen(false); onInfo(); }}>
    <BookOpen size={18} aria-hidden /><span className="nav-name">How It Works</span><span className="nav-short">Help</span>
  </button>;
  const inMenu = more.some(page => page.id === active);
  const destinations = entries => entries.map(page =>
    <Destination key={page.id} {...{ page, active, link, count, savedCount }} onChoose={open ? () => setOpen(false) : undefined} />);
  const tabs = <div className="mobile-nav">
    {destinations(main)}
    <button onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}
            data-selected={inMenu || undefined}>
      {open ? <ChevronDown size={19} aria-hidden /> : <LayoutGrid size={19} aria-hidden />}More
    </button>
  </div>;
  return (
    <nav className="site-navigation" id="main-nav" aria-label="Main navigation">
      <div className="section-links">
        {groups.map(({ label, pages }, i) => (
          <div key={label} className={i ? "nav-group nav-secondary" : "nav-group"} role="group" aria-label={label}>
            <p>{label}</p>
            {destinations(pages)}
          </div>
        ))}
        {guide}
      </div>
      {tabs}
      {open && <Dialog title="Browse HexCall" onClose={() => setOpen(false)}>
        <div className="mobile-directory">
          {destinations(more)}
        </div>
        <div className="nav-utilities">
          <button aria-label="Ranked Mode" aria-pressed={ranked} onClick={onRanked}>
            <Gamepad2 size={17} aria-hidden />Ranked Mode<span>{ranked ? "On" : "Off"}</span>
          </button>
          <button onClick={() => { setOpen(false); onRefresh(); }} disabled={busy}>
            <RefreshCw size={17} aria-hidden className={busy ? "animate-spin" : ""} />{busy ? "Refreshing…" : "Refresh Data"}
          </button>
          {guide}
        </div>
        {tabs}
      </Dialog>}
    </nav>
  );
}
