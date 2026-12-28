import ActionButton from "./ActionButton.jsx";
import React from "react";
import { AlertTriangle, ChevronsUp, Gem, Info, Repeat2, ShieldCheck, Shuffle, TrendingUp } from "lucide-react";
import { compCount, compRate, levelPercent, reportedLevels, unreportedBoards, LATE_AT_NINE, LATE_AT_TEN } from "./compEvidence.js";
import { emergingFloor } from "./rankingStats.js";
import { categories } from "./compRanking.js";
import { ConfidenceKey, PlacementConfidence } from "./RankingStats.jsx";
import { unlockFor, SERAPHINE, SONA, SMEECH } from "./unlocks.js";
import { sampleLabel } from "./feed.js";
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
  const levels = reportedLevels(comp).map(l => `Lv. ${l.level} · ${levelPercent(l.pct, l.all)}`);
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
    <ActionButton type="button" aria-haspopup="dialog" aria-label="How comp categories work"
      onClick={explain}><Info size={15} /></ActionButton>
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

function PlanEvidence({ comp, stats }) {
  const { plan, tier } = comp;
  if (!plan) return null;
  const { group, late, margin, measured, adjustment = 0 } = plan;
  const names = group?.others.map(sig => stats.comp_names?.[sig] || sig);
  const pooled = !late && group?.mean > comp.avg_placement + adjustment;
  const gates = [SERAPHINE, SONA, SMEECH].filter(id => comp.board.some(u => u.id === id)).map(unlockFor);
  return <div className="plan-evidence">
    <h4>{late ? "Late-game upgrade" : "Plan Rank #" + plan.rank + " · " + tier + " Tier"}</h4>
    {late && <p>Consider this upgrade once your board is stable and you can afford the levels.</p>}
    {gates.map(rule => <p key={rule.id}><strong>{rule.name}</strong> · {rule.requirement}</p>)}
    {group && <>
      <p>With {new Intl.ListFormat("en").format(names)}, this core averaged <strong>{group.mean.toFixed(2)}</strong> across {group.n.toLocaleString("en-US")} boards{group.top4 != null && <> with <strong>{format(group.top4)}</strong> Top 4</>}.</p>
      <p>These variants share a carry and at least six frequent units. We can’t see which version players aimed for.</p>
    </>}
    {adjustment > 0 && !pooled && <p>Most boards finished at level 9 or higher. Earlier finishes were weaker, so Plan Rank adds {adjustment.toFixed(2)} to this comp’s average. The recorded results below stay the same.</p>}
    {!late && <p>{pooled ? "The shared core’s weaker average" : adjustment > 0 ? "The adjusted average" : "This comp’s average"} plus {margin.toFixed(2)} for uncertainty determines its rank.
      {!measured && <> Without a reported error, we use the spread of equally likely placements from 1st to 8th divided by the square root of the board count.</>}</p>}
  </div>;
}

function RankedEvidence({ comp, stats }) {
  const levels = reportedLevels(comp);
  const omitted = unreportedBoards(levels, comp.n);
  const { skewed, small, reason, tenOnly } = comp.evidence;
  const Icon = icons[comp.category];
  const patch = stats.patch_label || stats.patch;
  const latest = stats.last_match_at && new Date(stats.last_match_at * 1000)
    .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const count = comp.n.toLocaleString("en-US");
  const total = stats.sample_size;
  return <section className="rank-evidence" data-category={comp.category}>
    <h3><Icon size={18} aria-hidden />{comp.category} <Playstyle comp={comp} /></h3>
    <PlanEvidence comp={comp} stats={stats} />
    {(skewed || small) && <div className="rank-caution">
      <h4><AlertTriangle size={15} aria-hidden />{skewed ? "Late-Game Sample" : "Small Sample"}</h4>
      {skewed && <p><strong>{reason}</strong>{" "}
        {tenOnly ? "Treat this as a late upgrade when you’re ahead. The win rate can’t tell you how often you’ll get there."
          : "Players who survive longer can afford more levels. Check your health and gold before committing."}</p>}
      {small && <p>{skewed && "Small sample. "}Fewer than 300 boards qualify, so results can shift quickly.</p>}
    </div>}
    <div>
      <h4>This Comp · {count} Final Boards</h4>
      <div className="rank-outcomes">
        <div>Avg. Place<b>{comp.avg_placement.toFixed(2)}</b><small>Lower is better</small></div>
        {["win_rate", "top4_rate"].map(key => {
          const n = compCount(comp, key);
          return <div key={key}>{key === "win_rate" ? "Win Rate" : "Top 4 Rate"}
            <b>{format(compRate(comp, key))}</b>
            {n != null && <small>{n.toLocaleString("en-US")} of {count}</small>}
          </div>;
        })}
      </div>
      <p>These lineups share a main trait and an estimated carry. Attempts that ended on another comp are excluded.</p>
    </div>
    <PlacementConfidence comp={comp} />
    {total >= comp.n && <div>
      <h4>All Ranked Boards · {total.toLocaleString("en-US")}</h4>
      <p>{count} boards matched this comp ({(comp.n / total * 100).toFixed(2)}% play rate).</p>
      <p className="rank-source">{[sampleLabel(stats.slice_label || ""), patch && "Patch " + patch, latest && "Latest match " + latest].filter(Boolean).join(" · ")}</p>
    </div>}
    {!!levels.length && <div className="rank-levels">
      <h4>Reported Finishing Levels</h4>
      <div className="rank-source"><span>Level</span><span /><b>Share</b><b>Avg. Place</b></div>
      {levels.map(l => <div key={l.level}>
        <span>Lv. {l.level}</span><meter min="0" max="1" value={l.pct} aria-label={`Level ${l.level} share`} />
        <b>{levelPercent(l.pct, l.all)}</b>
        <b>{Number.isFinite(l.avg) ? l.avg.toFixed(2) : "—"}</b>
      </div>)}
      <p className="rank-source">Players who survive longer can buy more XP. Reaching a higher level won’t guarantee the result shown.</p>
      {omitted > 0 && <p className="rank-source">{omitted.toLocaleString("en-US")} {omitted === 1 ? "board has" : "boards have"} no reported level. Shares use all {count} boards.</p>}
    </div>}
    {!!comp.profile?.three_stars?.length && <p>Frequent three-star upgrades include {comp.profile.three_stars.join(", ")}.</p>}
  </section>;
}

function RankingRules({ stats }) {
  return <>
    <p><strong>Plan Rank</strong> helps you choose a starting direction. Late-game upgrades appear separately under Late. Choose Avg. Place to sort all final boards by their recorded average.</p>
    <p>We compare comps with the same carry when their examples differ by at most one slot and at least six shared champions, including the carry, appear on half or more of each comp’s boards.</p>
    <p>When most boards finished at level 9 or higher, we also check how the comp scores if those finishes count for only half. We use this check only when both groups have placement data for at least {emergingFloor(stats)} boards each. Unreported levels keep their original weight.</p>
    <p>We take the weakest of the comp average, that level check and the shared core’s average weighted by board count. We then add one standard error of the comp’s average. A lower score ranks higher. The top 10% qualify for S and the next 20% for A only if their adjusted results beat 4.5.</p>
    <p>Late upgrades are sorted by their own average plus the same uncertainty adjustment. These rules are a guide. Final boards can’t tell us how often players tried and failed to reach a build.</p>
    <dl>{Object.entries(categories).map(([label, description]) => {
      const Icon = icons[label];
      return <div key={label} data-category={label}>
        <dt><Icon size={15} aria-hidden />{label}</dt><dd>{description}</dd>
      </div>;
    })}</dl>
    <ConfidenceKey />
    <p>Late means at least {LATE_AT_NINE * 100}% finished at level 9 or higher, or at least {LATE_AT_TEN * 100}% finished at level 10 or higher.</p>
    <p>Level ranges show two adjacent finishes with at least 30% each and a gap of at most 10 percentage points. Reroll costs follow the three-star carry or the cost shared by frequent three-star targets.</p>
  </>;
}

export function RankingGuide({ comp, stats, onClose }) {
  return <Dialog title={comp ? <CompName comp={comp} /> : "How to Read the Rankings"} onClose={onClose}>
    <div className="ranking-guide">
      {comp ? <>
        <RankedEvidence comp={comp} stats={stats} />
        <details className="rank-rules">
          <summary>How to Read the Rankings</summary>
          <RankingRules stats={stats} />
        </details>
      </> : <RankingRules stats={stats} />}
    </div>
  </Dialog>;
}
