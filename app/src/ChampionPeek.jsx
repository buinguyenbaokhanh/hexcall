import { EntryHover } from "./Pairings.jsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight, ChevronDown, Coins, Crosshair, Crown, Droplet, Heart, LockKeyhole, MousePointerClick,
  Shield, ShieldPlus, Star, Swords, X, Zap,
} from "lucide-react";
import { ChampionContext, useChampionPreview } from "./championPreview.js";
import { ItemHover, MiniItemIcon } from "./icons.jsx";
import { COST_COLORS } from "./table.jsx";
import { compCount } from "./compEvidence.js";
import { unlockFor } from "./unlocks.js";
import { navigate } from "./Navigation.jsx";
import "./champion-peek.css";

// Short explanations of the active class bonuses for Prismatic Tour.
const CLASS_HELP = {
  Arcanist: "Adds ability power to the whole team, with more for Arcanists.",
  Bodyguard: "Grants defenses and protects allies while a Bodyguard is alive.",
  Choreographer: "Shields frontliners and boosts backline damage. Choreographers get twice the bonus.",
  Collab: "Each member becomes Inspired after dealing or taking damage 8 times, gaining Attack Damage and Ability Power.",
  Encore: "When an ability fires projectiles, it fires one extra projectile at reduced strength.",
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

export function ChampionUnlock({ rule }) {
  if (!rule) return null;
  return <section className="champion-unlock" aria-label={"How to unlock " + rule.name}>
    <strong><LockKeyhole size={13} aria-hidden />Unlock {rule.name}</strong>
    <div>{rule.requirement}</div>
    {rule.hint && <p>{rule.hint}</p>}
  </section>;
}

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
        {names.map((t) => <EntryHover key={t} kind="traits" name={t}>
          {traits[t]?.icon && <img src={traits[t].icon} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
          {traits[t]?.name || t}
        </EntryHover>)}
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

// Keep a comp's exact item set together. Where none was published, show one
// real ranked combination from this sample, prioritising the most observations
// among the reported full sets. The feed only includes the leading builds.
function Equipment({ unit, id, stats, itemMeta, pinned }) {
  const inComp = unit?.items?.length > 0;
  // Thief's Gloves rolls its other two slots each round. Don't present
  // those generated items as a combination players can put together.
  const randomSlots = (item) => item.includes("ThiefsGloves");
  const gloves = unit?.items?.find(randomSlots);
  const build = inComp ? unit : stats.unit_items?.[id]
    ?.filter((row) => row.items?.length === 3 && row.n > 0 && row.items.every((item) =>
      !randomSlots(item) && (!itemMeta[item] || itemMeta[item].recipe?.length === 2)))
    .sort((a, b) => b.n - a.n)[0];
  if (!build) return null;
  const choices = build.items.slice(0, 3).flatMap((item, i) => {
    if (gloves && item !== gloves) return [];
    const meta = itemMeta[item];
    return [{
      name: meta?.name || build.names?.[i] || stats.item_names?.[item] || item,
      icon: meta?.icon || build.item_icons?.[i] || build.icons?.[i] || stats.item_icons?.[item],
      item, meta,
    }];
  });
  // A preview is a tooltip, so keep interactive controls in the pinned dialog.
  return (
    <section className="peek-block peek-build">
      <div className="peek-section">
        <strong>{unit?.popularItems ? "Popular Item Options" : inComp ? "Items in This Comp" : "Ranked Build"}</strong>
        {!inComp && <span>{build.n.toLocaleString("en-US")} Uses
          {Number.isFinite(build.avg_placement) && ` · ${build.avg_placement.toFixed(2)} Avg. Place`}</span>}
      </div>
      <div className="peek-equipment">
        <ul className="peek-items">
          {choices.map(({ name, icon, item, meta }, i) => (
            <li key={i}>
              <ItemHover as={pinned ? "button" : "span"} className="peek-choice"
                name={name} itemId={item} src={icon} meta={meta}
                {...(pinned && { type: "button", "aria-label": name + (meta?.recipe?.length === 2 ? " Recipe" : "") })}>
                <MiniItemIcon name={name} src={icon} size={32} />
                <span className="peek-item-name">{name}</span>
              </ItemHover>
            </li>
          ))}
          {gloves && <li className="peek-random">The other two items change each round.</li>}
        </ul>
      </div>
      {pinned && <p className="peek-recipe-hint">Select an item for recipes and pairings.</p>}
    </section>
  );
}

function SampleDetails({ ranked, stats, name, pinned }) {
  const [expanded, setExpanded] = useState(false);
  if (!(ranked?.n > 0)) return <section className="peek-block">
    <strong>Ranked Results</strong>
    <p>Not enough ranked boards in this sample.</p>
  </section>;
  const patch = stats.patch_label || stats.patch;
  const won = compCount(ranked, "win_rate");
  const placed = compCount(ranked, "top4_rate");
  return <section className="peek-block peek-evidence">
    <button type="button" tabIndex={pinned ? 0 : -1} aria-expanded={expanded} aria-controls="peek-sample"
      onClick={() => setExpanded(!expanded)}>
      <strong>Ranked Results</strong>
      <span>All Comps · {ranked.n.toLocaleString("en-US")} Boards</span>
      <ChevronDown size={15} aria-hidden />
    </button>
    <dl className="peek-ranks">
      <div><dt>Avg. Place</dt><dd>{ranked.avg_placement?.toFixed(2) ?? "—"}</dd></div>
      <div><dt>Top 4</dt><dd>{percent(ranked.top4_rate)}</dd></div>
      <div><dt>Win Rate</dt><dd>{percent(ranked.win_rate)}</dd></div>
      <div><dt>Play Rate</dt><dd>{percent(ranked.play_rate)}</dd></div>
    </dl>
    <div id="peek-sample" hidden={!expanded}>
      <span>{[patch && "Patch " + patch, stats.slice_label].filter(Boolean).join(" · ")}</span>
      <p>{name} appeared on {ranked.n.toLocaleString("en-US")}
        {stats.sample_size >= ranked.n && ` of ${stats.sample_size.toLocaleString("en-US")}`} final boards across all comps.</p>
      {won != null && placed != null &&
        <p>{placed.toLocaleString("en-US")} finished in the top four, including {won.toLocaleString("en-US")} wins.</p>}
    </div>
  </section>;
}

function ChampionCard({ entry, stats: sample, championMeta, traitMeta, itemMeta, close }) {
  const stats = sample || {};
  const { unitId: id, unit, pinned } = entry;
  const meta = championMeta[id] || {};
  const name = meta.name || stats.champion_names?.[id] || entry.name;
  const ranked = stats.champions?.[id];
  const classes = meta.classes;
  const traits = (meta.traits || []).filter((t) => !classes?.includes(t));
  const splash = stats.champion_icons?.[id] || unit?.icon || meta.icon;
  const currentPatch = !meta.stats_patch || meta.stats_patch === (stats.patch_label || stats.patch);
  const bonuses = Number(stats.tft_set) === 19 && classes?.filter((t) => CLASS_HELP[t]);
  return (
    <div className="peek-card" id={pinned ? undefined : "champion-preview"}
      style={{ "--unit-color": COST_COLORS[meta.cost] || "var(--accent)" }}>
      <div role={pinned ? undefined : "tooltip"}>
        <header className="peek-header">
          {splash && <img key={splash} className="peek-splash" src={splash} alt=""
                           onError={(e) => { e.currentTarget.hidden = true; }} />}
          <h3>{name}</h3>
          <div className="peek-role">
            {!!meta.cost && <span className="peek-cost"><Coins size={14} />{meta.cost} Gold</span>}
            {meta.role || meta.role_group || "Champion"}
          </div>
          <div className="peek-profile">
            {classes && <Tags title={classes.length > 1 ? "Classes" : "Class"} names={classes} traits={traitMeta} />}
            {!!traits.length && <Tags title={classes ? (traits.length > 1 ? "Origins" : "Origin") : "Traits"} names={traits} traits={traitMeta} />}
            {!classes && !traits.length && <p>Class and trait data unavailable.</p>}
          </div>
          {pinned && <button type="button" className="icon-btn" aria-label="Close Champion Stats" onClick={close}><X size={19} /></button>}
          {(unit?.star || unit?.carry) && <div className="peek-target">
            {unit.carry && <><Crown size={13} /> Carry</>}
            {unit.star && <span>{unit.star}<Star size={11} fill="currentColor" aria-label="Stars" /></span>}
          </div>}
        </header>
        <ChampionUnlock rule={unlockFor(id)} />
        {!!bonuses?.length && <div className="peek-bonuses">
          {bonuses.map((t) => <p key={t}><b>{t}</b> · {CLASS_HELP[t]}</p>)}
        </div>}
        {currentPatch && <BaseStats meta={meta} />}
        <Equipment key={id} unit={unit} id={id} stats={stats} itemMeta={itemMeta} pinned={pinned} />
      </div>
      <SampleDetails key={id} {...{ ranked, stats, name, pinned }} />
      {pinned ? <button type="button" className="peek-link" onClick={() => { close(); navigate("champions", name); }}>
        View in Champions <ArrowUpRight size={15} /></button>
        : entry.anchor.classList.contains("champion-trigger") && <div className="peek-tip"><MousePointerClick size={13} /> Click Portrait to Pin</div>}
    </div>
  );
}

// Keep the card next to the portrait, even over a guide in the modal top layer.
function Preview({ entry, actions, children, cardRef: ref }) {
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
        const useRight = right && (!left || bounds.right - rect.right <= rect.left - bounds.left);
        x = useRight ? bounds.right + gap : bounds.left - w - gap;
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
    // An item or trait's expanded evidence scrolls in a portal beside this
    // card. It belongs to the preview even though it isn't a DOM child.
    const hide = (e) => {
      if (!card.contains(e.target) && !e.target.closest?.(".hc-tooltip")) actions.close();
    };
    anchor.setAttribute("aria-describedby", "champion-preview");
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
    <div className="champion-preview scroll-thin" ref={ref}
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

// A build can be several portraits away. Delay switching champions while the
// pointer moves through the triangle between the portrait and the open card.
// Keep horizontal scans along the lineup and keyboard navigation immediate.
function headingToCard(origin, point, card) {
  if (!origin || !point || !card) return false;
  const { left, right, top, bottom } = card.getBoundingClientRect();
  const crosses = (from, to, edge, start, end, low, high) => {
    const t = (to - from) / (edge - from);
    if (t < 0 || t > 1) return false;
    return end >= start + (low - start) * t - 10 && end <= start + (high - start) * t + 10;
  };
  if (origin.x < left || origin.x > right) {
    return Math.abs(point.y - origin.y) > 3 &&
      crosses(origin.x, point.x, origin.x < left ? left : right, origin.y, point.y, top, bottom);
  }
  if (origin.y < top || origin.y > bottom) {
    return crosses(origin.y, point.y, origin.y < top ? top : bottom, origin.x, point.x, left, right);
  }
  return false;
}

export function ChampionProvider({ children, ...data }) {
  const [entry, setEntry] = useState(null);
  const dialogRef = useRef(null);
  const cardRef = useRef(null);
  const actions = useMemo(() => {
    let timer, origin;
    const stay = () => clearTimeout(timer);
    const close = () => {
      stay();
      // Restore keyboard focus while pinned so the portrait won't reopen on focus.
      dialogRef.current?.close();
      setEntry(null);
    };
    return {
      stay, close,
      movingToCard(anchor, point) {
        return cardRef.current && !cardRef.current.contains(anchor) &&
          headingToCard(origin, point, cardRef.current);
      },
      dismissPreview(anchor) {
        // A recipe opened inside a champion card belongs to that card.
        if (cardRef.current?.contains(anchor) || dialogRef.current) return;
        stay();
        setEntry(prev => prev?.pinned ? prev : null);
      },
      leave() {
        stay();
        timer = setTimeout(() => setEntry((prev) => prev?.pinned ? prev : null), 280);
      },
      show(next, point) {
        stay();
        const display = () => {
          origin = point;
          setEntry((prev) => prev?.pinned ? prev : next);
        };
        if (headingToCard(origin, point, cardRef.current)) {
          timer = setTimeout(display, 180);
          return false;
        }
        display();
        return true;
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
        : <Preview entry={entry} actions={actions} cardRef={cardRef}>{card}</Preview>)}
    </ChampionContext.Provider>
  );
}
