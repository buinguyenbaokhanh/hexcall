import React, { useRef, useState } from "react";
import { ChevronRight, Compass, Gem, Trophy, Users, X } from "lucide-react";
import "./get-started.css";

const preference = "hexcall:get-started";

// Only expand automatically on an unfiltered landing. Typing in the comp
// search edits that same visit's URL and should never move the list.
function initialVisit(key) {
  if (!["", "#/", "#/comps"].includes(location.hash)) return null;
  try {
    if (localStorage.getItem(preference)) return null;
  } catch { /* Keep the choice in memory when storage is blocked. */ }
  return key;
}

function Choice({ icon: Icon, label, hint, kind, href, onClick }) {
  const Control = href ? "a" : "button";
  return <Control className="start-choice" data-kind={kind} href={href} onClick={onClick}
      aria-label={label} aria-describedby={"start-" + kind}>
    <Icon className="start-symbol" size={22} aria-hidden />
    <span><strong>{label}</strong><small id={"start-" + kind}>{hint}</small></span>
    <ChevronRight className="start-arrow" size={16} aria-hidden />
  </Control>;
}

export default function GetStarted({ available, visitKey }) {
  const [expandedFor, setExpandedFor] = useState(() => initialVisit(visitKey));
  const container = useRef(null);
  if (!available) return null;

  function close() {
    setExpandedFor(null);
    try { localStorage.setItem(preference, "hidden"); } catch { /* Session only. */ }
  }
  function follow(event) {
    if (!event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) close();
  }
  function explore() {
    close();
    requestAnimationFrame(() => {
      const tab = document.getElementById("all-comps");
      tab?.focus({ preventScroll: true });
      tab?.scrollIntoView({ block: "start" });
    });
  }
  function toggle() {
    if (expandedFor === visitKey) close();
    else setExpandedFor(visitKey);
    requestAnimationFrame(() => container.current?.querySelector("a, button")?.focus({ preventScroll: true }));
  }

  return <div className="start-wrap" ref={container}>
    {expandedFor !== visitKey ? <button className="start-reopen" onClick={toggle}>
      <Compass size={15} aria-hidden />Get Started
    </button> : <section aria-label="Get Started" className="start-choices">
      <Choice kind="items" icon={Gem} label="I Have Items" hint="Match components to comps"
        href="#/advisor?start=items" onClick={follow} />
      <Choice kind="champions" icon={Users} label="I Have Champions" hint="Build around units you own"
        href="#/advisor?mode=pivot&start=champions" onClick={follow} />
      <Choice kind="meta" icon={Trophy} label="Explore the Meta" hint="Browse ranked team comps"
        onClick={explore} />
      <button className="start-dismiss" aria-label="Dismiss Get Started" title="Dismiss Get Started" onClick={toggle}>
        <X size={17} aria-hidden />
      </button>
    </section>}
  </div>;
}
