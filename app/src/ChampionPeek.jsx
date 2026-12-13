import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight, Coins, Crosshair, Crown, Droplet, Heart, MousePointerClick,
  Shield, ShieldPlus, Star, Swords, X, Zap,
} from "lucide-react";
import { ChampionContext, useChampionPreview } from "./championPreview.js";
import { ChampionIcon, ItemIcon } from "./icons.jsx";
import { COST_COLORS } from "./table.jsx";
import { navigate } from "./Navigation.jsx";
import "./champion-peek.css";

// Short explanations of the active class bonuses for Prismatic Tour.
const CLASS_HELP = {
  Arcanist: "Adds ability power to the whole team, with more for Arcanists.",
  Bodyguard: "Grants defenses and protects allies while a Bodyguard is alive.",
  Choreographer: "Shields frontliners and boosts backline damage. Choreographers get twice the bonus.",
  Collab: "The group changes each game. Combat builds Inspiration for extra damage and champion copies.",
  Encore: "Repeats each spell at reduced strength.",
  Frontman: "Adds team health. Frontmen get a larger bonus that grows on their first cast.",
  Hitmaker: "Boosts attack damage, especially on the Hitmakers holding the most items.",
  Juggernaut: "Reduces incoming damage more as health drops.",
  Manager: "Creates a Spotlight hex that powers up the ally standing on it.",
  Prodigy: "Restores mana faster for everyone, especially Prodigies.",
  Renegade: "Boosts precision, critical strike chance and critical strike damage.",
  Slayer: "Gains attack speed and healing from damage as health drops.",
  Swiftstriker: "Speeds up attacks for everyone. Swiftstrikers gain more speed up to five times.",
  Trickshot: "Attacks and spells bounce to other targets for reduced damage.",
};

export function ChampionButton({ unitId, name, unit, children, className = "", ...props }) {
  const { hover, button } = useChampionPreview(unitId, name, unit);
  if (!button) return <span className={className}>{children}</span>;
  return (
    <button type="button" className={`champion-trigger inline-flex ${className}`}
            aria-label={`Inspect ${name}`} aria-haspopup="dialog"
            {...props} {...hover} {...button}>{children}</button>
  );
}

function Tags({ title, names, traits }) {
  return (
    <div className="peek-tags">
      <span>{title}</span>
      <div>
        {names.map((t) => <span key={t}>
          {traits[t]?.icon && <img src={traits[t].icon} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
          {traits[t]?.name || t}
        </span>)}
        {!names.length && <small>No Fixed Class</small>}
      </div>
    </div>
  );
}

function BaseStats({ meta }) {
  const s = meta.stats || {};
  const mana = s.Mana == null ? null :
    meta.starting_mana == null ? s.Mana : `${meta.starting_mana}/${s.Mana}`;
  const stats = [
    [Heart, "Health", s.Health, "#73e3b3"],
    [Shield, "Armor", s.Armor, "#ffcb82"],
    [ShieldPlus, "Magic Resist", s.MagicResist, "#91d6fa"],
    [Swords, "Attack Dmg", s.AD, "#ff9488"],
    [Zap, "Atk Speed", s.AS, "#fbd57d"],
    [Droplet, "Mana", mana, "#95baff"],
  ].filter(([, , value]) => value != null);
  if (!stats.length && !meta.attack_range) return null;
  return (
    <section className="peek-block">
      <div className="peek-section"><strong>Base Stats · 1★</strong>
        {meta.attack_range && <span><Crosshair size={13} />Range {meta.attack_range} {meta.attack_range === 1 ? "Hex" : "Hexes"}</span>}
      </div>
      <dl className="peek-base">
        {stats.map(([Icon, key, value, color]) => (
          <div key={key}><dt><Icon size={13} color={color} aria-hidden />{key}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </section>
  );
}

const percent = (n) => Number.isFinite(n) ? (n * 100).toFixed(1) + "%" : "—";

function ChampionCard({ entry, stats: sample, championMeta, traitMeta, itemMeta, close }) {
  const stats = sample || {};
  const { unitId: id, unit, pinned } = entry;
  const meta = championMeta[id] || {};
  const name = meta.name || stats.champion_names?.[id] || entry.name;
  const ranked = stats.champions?.[id];
  const classes = meta.classes;
  const traits = (meta.traits || []).filter((t) => !classes?.includes(t));
  const equipment = unit?.items?.slice(0, 3) || [];
  const currentPatch = !meta.stats_patch || meta.stats_patch === (stats.patch_label || stats.patch);
  const bonuses = Number(stats.tft_set) === 19 && classes?.filter((t) => CLASS_HELP[t]);
  return (
    <div className="peek-card" style={{ "--unit-color": COST_COLORS[meta.cost] || "var(--accent)" }}>
      <header className="peek-header">
        <ChampionIcon src={meta.icon || stats.champion_icons?.[id] || unit?.icon} name={name} size={46} />
        <div>
          <h3>{name}</h3>
          <p>{meta.role || meta.role_group || "Champion"}</p>
        </div>
        {!!meta.cost && <span className="peek-cost"><Coins size={14} />{meta.cost} Gold</span>}
        {pinned && <button type="button" className="icon-btn" aria-label="Close Champion Stats" onClick={close}><X size={19} /></button>}
      </header>
      <div className="peek-profile">
        {classes && <Tags title={classes.length > 1 ? "Classes" : "Class"} names={classes} traits={traitMeta} />}
        {!!traits.length && <Tags title={classes ? (traits.length > 1 ? "Origins" : "Origin") : "Traits"} names={traits} traits={traitMeta} />}
        {!classes && !traits.length && <p>Class and trait data unavailable.</p>}
        {!!bonuses?.length && bonuses.map((t) => (
          <p key={t}>{bonuses.length > 1 && <b>{t} · </b>}{CLASS_HELP[t]}</p>
        ))}
      </div>
      {currentPatch && <BaseStats meta={meta} />}
      <section className="peek-block">
        <div className="peek-section"><strong>Ranked Results</strong>
          {ranked?.n > 0 && <span>{ranked.n.toLocaleString("en-US")} Boards</span>}
        </div>
        {ranked?.n > 0 ? <dl className="peek-ranks">
          <div><dt>Avg. Place</dt><dd>{ranked.avg_placement?.toFixed(2) ?? "—"}</dd></div>
          <div><dt>Top 4</dt><dd>{percent(ranked.top4_rate)}</dd></div>
          <div><dt>Win Rate</dt><dd>{percent(ranked.win_rate)}</dd></div>
          <div><dt>Play Rate</dt><dd>{percent(ranked.play_rate)}</dd></div>
        </dl> : <p>Not enough ranked boards in this sample.</p>}
      </section>
      {unit && (unit.star || unit.carry || equipment.length > 0) && <section className="peek-block peek-build">
        <div className="peek-section">
          <strong>{unit.carry && <Crown size={14} />} {unit.carry ? "Carry" : "This Comp"}
            {unit.star && <span>· {unit.star}<Star size={11} fill="currentColor" /></span>}</strong>
          <span>{equipment.map((item, i) => <ItemIcon key={i} src={unit.item_icons?.[i] || itemMeta[item]?.icon}
             name={itemMeta[item]?.name || stats.item_names?.[item] || item} size={24} />)}</span>
        </div>
        {equipment.length > 0 && <p>{equipment.map((item) => itemMeta[item]?.name || stats.item_names?.[item] || item).join(" · ")}</p>}
      </section>}
      {pinned ? <button type="button" className="peek-link" onClick={() => { close(); navigate("champions", name); }}>
        View in Champions <ArrowUpRight size={15} /></button>
        : entry.anchor.classList.contains("champion-trigger") && <div className="peek-tip"><MousePointerClick size={13} />Click to Keep Open</div>}
    </div>
  );
}

// Keep the card next to the portrait, even over a guide in the modal top layer.
function Preview({ entry, actions, children }) {
  const ref = useRef(null);
  const { anchor } = entry;
  useLayoutEffect(() => {
    const card = ref.current;
    function place() {
      if (!anchor.isConnected) return actions.close();
      const rect = anchor.getBoundingClientRect();
      const lineup = anchor.closest(".comp-lineup, .advisor-roster, .position-field");
      // Keep the entire row under the pointer clear as players scan across it.
      const bounds = lineup?.getBoundingClientRect() || rect;
      const w = card.offsetWidth, gap = 9;
      const clamp = (v, max) => Math.max(gap, Math.min(max - gap, v));
      const right = bounds.right + w + gap * 2 <= innerWidth;
      const left = bounds.left >= w + gap * 2;
      const above = rect.top - gap * 2, below = innerHeight - rect.bottom - gap * 2;
      const beside = (right || left) && (lineup || anchor.closest(".db-champion, .site-search, .journal-list")
        || Math.max(above, below) < card.scrollHeight + 2);
      card.style.maxHeight = beside ? "" : Math.max(100, above, below) + "px";
      const h = card.offsetHeight;
      let x = rect.left + (rect.width - w) / 2;
      let y = above >= h || above >= below ? rect.top - h - gap : rect.bottom + gap;
      if (beside) {
        x = right ? bounds.right + gap : bounds.left - w - gap;
        y = rect.top + (rect.height - h) / 2;
      }
      card.style.left = clamp(x, innerWidth - w) + "px";
      card.style.top = clamp(y, innerHeight - h) + "px";
    }
    const observer = new ResizeObserver(place);
    observer.observe(card);
    observer.observe(anchor);
    place();
    const escape = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        actions.close();
      }
    };
    const hide = (e) => { if (!card.contains(e.target)) actions.close(); };
    anchor.setAttribute("aria-describedby", card.id);
    window.addEventListener("resize", place);
    document.addEventListener("keydown", escape, true);
    document.addEventListener("scroll", hide, true);
    return () => {
      observer.disconnect();
      anchor.removeAttribute("aria-describedby");
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("scroll", hide, true);
    };
  }, [anchor, actions]);
  return createPortal(
    <div className="champion-preview scroll-thin" ref={ref} role="tooltip" id="champion-preview"
         onPointerEnter={actions.stay} onPointerLeave={actions.leave}>{children}</div>,
    anchor.closest("dialog") || document.body,
  );
}

function Inspector({ name, close, dialogRef, children }) {
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, [dialogRef]);
  return createPortal(
    <dialog className="champion-dialog scroll-thin" aria-label={`${name} Stats`} ref={dialogRef}
            onCancel={(e) => { e.preventDefault(); e.stopPropagation(); close(); }}
            onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {children}
    </dialog>, document.body,
  );
}

export function ChampionProvider({ children, ...data }) {
  const [entry, setEntry] = useState(null);
  const dialogRef = useRef(null);
  const actions = useMemo(() => {
    let timer;
    let ignorePointer = false;
    const stay = () => clearTimeout(timer);
    const close = () => {
      stay();
      // Restore keyboard focus while pinned so the portrait won't reopen on focus.
      if (dialogRef.current?.open) {
        ignorePointer = true;
        dialogRef.current.close();
        // Removing the backdrop can also emit pointerenter under a stationary mouse.
        requestAnimationFrame(() => { ignorePointer = false; });
      }
      setEntry(null);
    };
    return {
      stay, close,
      leave() {
        stay();
        timer = setTimeout(() => setEntry((prev) => prev?.pinned ? prev : null), 115);
      },
      show(next) {
        if (ignorePointer && next.pointer) return;
        stay();
        setEntry((prev) => prev?.pinned ? prev : next);
      },
    };
  }, []);
  useEffect(() => {
    window.addEventListener("hashchange", actions.close);
    return () => {
      window.removeEventListener("hashchange", actions.close);
      actions.stay();
    };
  }, [actions]);
  useEffect(() => { actions.close(); }, [actions, data.sliceId, data.stats?.tft_set]);
  const card = entry && <ChampionCard entry={entry} {...data} close={actions.close} />;
  return (
    <ChampionContext.Provider value={actions}>
      {children}
      {entry && (entry.pinned
        ? <Inspector dialogRef={dialogRef} name={entry.name} close={actions.close}>{card}</Inspector>
        : <Preview entry={entry} actions={actions}>{card}</Preview>)}
    </ChampionContext.Provider>
  );
}
