import React from "react";
import { AlertTriangle, ChevronsUp, Gem, Info, Repeat2, ShieldCheck, Shuffle, TrendingUp } from "lucide-react";
import { categories } from "./compRanking.js";
import Dialog from "./Dialog.jsx";

export function CompName({ comp, name = comp.name }) {
  const trait = comp.main_trait?.name;
  const carry = comp.board?.find((unit) => unit.carry)?.name;
  // Match the published fields so multi-word names stay intact. Keep custom
  // titles and any disambiguating suffix added by the publisher verbatim.
  const base = `${trait} ${carry}`;
  if (!name || !trait || !carry || (name !== base && !name.startsWith(base + " ("))) return name;
  return <><span className="comp-trait">{trait}</span>{" "}<span className="comp-carry">{carry}</span>{name.slice(base.length)}</>;
}

const format = value => (100 * value).toFixed(1) + "%";
function styleHint(comp) {
  const targets = comp.profile?.three_stars || [];
  if (comp.style.endsWith("Reroll")) return targets.length
    ? "Frequent three-star upgrades · " + targets.join(", ") : "Based on reported finishes";
  const levels = (comp.levels || []).map(l => `Lv. ${l.level} · ${format(l.pct)}`);
  return levels.length ? "Final levels\n" + levels.join("\n") : "Most common finishing level";
}

export function Playstyle({ comp }) {
  if (!comp.style) return null;
  const kind = comp.style.endsWith("Reroll") ? "roll" : comp.style.endsWith("Cap") ? "cap" : "level";
  const Icon = { roll: Repeat2, cap: Gem, level: ChevronsUp }[kind];
  return <span className="comp-playstyle" data-kind={kind} title={styleHint(comp)}>
    <Icon size={15} strokeWidth={2.3} aria-hidden />{comp.style}
  </span>;
}

const icons = { Consistent: ShieldCheck, "High Ceiling": TrendingUp, Situational: Shuffle };
export function CategoryFilters({ value, choose, explain }) {
  return <div className="category-filters" role="group" aria-label="Filter by comp category">
    {Object.entries(categories).map(([label, description]) => {
      const Icon = icons[label];
      return <button key={label} type="button" data-category={label} aria-pressed={value === label} title={description}
        onClick={() => choose(value === label ? "" : label)}>
        <Icon size={15} aria-hidden />{label}
      </button>;
    })}
    <button type="button" aria-haspopup="dialog" aria-label="How comp categories work"
      title="How comp categories work" onClick={explain}><Info size={15} /></button>
  </div>;
}

export function SampleFlag({ caution }) {
  return caution ? <span className="sample-flag" title={caution} role="img" aria-label={caution}>
    <AlertTriangle size={13} aria-hidden />
  </span> : null;
}

export function CategoryButton({ comp, onClick }) {
  const Icon = icons[comp.category];
  return <button type="button" className="comp-category" data-category={comp.category}
    title={[categories[comp.category], comp.caution].filter(Boolean).join("\n")} aria-haspopup="dialog"
    aria-label={`${comp.category} · ${comp.name}${comp.caution ? " · Sample caution" : ""} · View evidence`}
    onClick={onClick}><Icon size={17} strokeWidth={2.2} aria-hidden />{comp.category}</button>;
}

export function RankingGuide({ comp, onClose }) {
  return <Dialog title={comp ? <CompName comp={comp} /> : "How to Read the Rankings"} onClose={onClose}>
    <div className="ranking-guide">
      {comp && <section>
        <h3>{comp.category} <Playstyle comp={comp} /></h3>
        <p>{comp.n.toLocaleString()} boards · {format(comp.top4_rate)} Top 4 · {format(comp.win_rate)} wins</p>
        {comp.caution && <p className="sample-caution"><AlertTriangle size={15} />{comp.caution}</p>}
        {!!comp.profile?.three_stars?.length && <p>Frequent three-star upgrades include {comp.profile.three_stars.join(", ")}.</p>}
        {!!comp.levels?.length && <div className="rank-levels">
          <h4>Reported Finishing Levels</h4>
          {comp.levels.map(({ level, pct }) => <div key={level}>
            <span>Lv. {level}</span><meter min="0" max="1" value={pct} aria-label={`Level ${level} share`} />
            <b>{format(pct)}</b>
          </div>)}
        </div>}
      </section>}
      <p>Tiers rank average placement on completed boards. Players who aimed for a comp but never built it are missing from its results.</p>
      <dl>{Object.entries(categories).map(([label, description]) => {
        const Icon = icons[label];
        return <div key={label} data-category={label} data-active={comp?.category === label}>
          <dt><Icon size={15} aria-hidden />{label}</dt><dd>{description}</dd>
        </div>;
      })}</dl>
      <p>We flag samples under 300 boards and late finishes when at least 90% finished at level 9 or higher, or 30% finished at level 10.</p>
      <p>Level ranges show two adjacent finishes with at least 30% each and a gap of at most 10 percentage points. Reroll costs follow the three-star carry or the cost shared by frequent three-star targets.</p>
    </div>
  </Dialog>;
}
