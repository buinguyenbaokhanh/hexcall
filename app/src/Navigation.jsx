import React, { useEffect, useRef, useState } from "react";
import Dialog from "./Dialog.jsx";
import {
  BookOpen, Gem, History, Layers, LayoutGrid, Shield, Sparkles,
  Swords, TrendingUp, Users, Zap,
} from "lucide-react";

export const groups = [
  { label: "Meta", pages: [
    { id: "comps", title: "Team Comps", Icon: Swords,
      description: "Explore ranked boards, their carries, and the items that tie them together." },
    { id: "trends", title: "Meta Trends", Icon: TrendingUp,
      description: "Track placements and play rates across match days." },
  ] },
  { label: "Tools", pages: [
    { id: "advisor", title: "Build Advisor", Icon: Sparkles,
      description: "Find boards that fit your augment choices." },
    { id: "planner", title: "Item Planner", Icon: Layers,
      description: "Turn your components into items and find the units that use them." },
  ] },
  { label: "Database", pages: [
    { id: "champions", title: "Champion Tier List", navLabel: "Champions", Icon: Users,
      description: "Compare unit placements, traits, and item builds." },
    { id: "items", title: "Item Tier List", navLabel: "Items", Icon: Gem,
      description: "Find strong item holders and the components for each recipe." },
    { id: "traits", title: "Trait Breakpoints", navLabel: "Traits", Icon: Shield,
      description: "Compare each synergy across its active levels." },
    { id: "augments", title: "Augment Library", navLabel: "Augments", Icon: Zap,
      description: "Search augment effects and find related champions and traits." },
  ] },
  { label: "Personal", pages: [
    { id: "review", title: "Match Review", Icon: History,
      description: "Look up your games and compare your boards with the ranked sample." },
  ] },
];

const pages = new Map(groups.flatMap((group) =>
  group.pages.map((page) => [page.id, { ...page, group: group.label }])));
export const pageFor = (id) => pages.get(id);
export const currentPage = () => {
  const id = window.location.hash.slice(2).split("?")[0];
  return pages.has(id) ? id : "comps";
};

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
  const resetFilters = useRef(onLinkedSearch);
  resetFilters.current = onLinkedSearch;
  useEffect(() => {
    function restore() {
      if (currentPage() !== page) return;
      const text = routeQuery();
      setQuery(text || "");
      if (text !== null) resetFilters.current?.();
    }
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [page]);
  function edit(text) {
    setQuery(text);
    window.history.replaceState(window.history.state, "", pageLink(page, text || null));
  }
  return [query, edit];
}

const shortcuts = [["comps", "Comps"], ["advisor", "Advisor"], ["planner", "Planner"], ["champions", "Units"]];

function PageLinks({ active, onChoose }) {
  return groups.map(({ label, pages: entries }) => (
    <div className="nav-group" key={label}>
      <p>{label}</p>
      {entries.map(({ id, title, navLabel, Icon }) => (
        <a key={id} href={pageLink(id)} aria-current={active === id ? "page" : undefined}
           title={navLabel || title} onClick={onChoose}>
          <Icon size={18} aria-hidden="true" /><span>{navLabel || title}</span>
        </a>
      ))}
    </div>
  ));
}

export default function Navigation({ active, onInfo }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function close() { setOpen(false); }
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, []);
  const guide = <button className="nav-guide" title="How It Works" onClick={() => { setOpen(false); onInfo(); }}>
    <BookOpen size={17} /><span>How It Works</span>
  </button>;
  const inMenu = !shortcuts.some(([id]) => id === active);
  return (
    <nav className="site-navigation" id="main-nav" aria-label="Main navigation">
      <div className="section-links">
        <PageLinks active={active} />
        {guide}
      </div>
      <div className="mobile-nav">
        {shortcuts.map(([id, name]) => {
          const { Icon } = pageFor(id);
          return <a key={id} href={pageLink(id)} aria-current={active === id ? "page" : undefined}>
            <Icon size={20} />{name}
          </a>;
        })}
        <button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
                data-selected={inMenu || undefined}><LayoutGrid size={19} />More</button>
      </div>
      {open && <Dialog title="Browse HexCall" onClose={() => setOpen(false)}>
        <div className="mobile-directory">
          <PageLinks active={active} onChoose={() => setOpen(false)} />
          {guide}
        </div>
      </Dialog>}
    </nav>
  );
}
