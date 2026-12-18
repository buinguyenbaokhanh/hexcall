import React, { useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Sparkles } from "lucide-react";
import { catalogue } from "./augmentCatalogue.js";
import { fitScore } from "./fit.jsx";
import { AugmentIcon, ChampionIcon, ItemIcon } from "./icons.jsx";
import { EntryHover, Pairings } from "./Pairings.jsx";
import { ChampionButton } from "./ChampionPeek.jsx";
import { levelPlans } from "./levelPlans.js";
import { lineupUnits } from "./compRanking.js";
import { unitGuide } from "./unitGuide.js";
import BuildUnlocks from "./BuildUnlocks.jsx";
import { boardUnlocks } from "./unlocks.js";

export default function GuideTips({ comp, view, stats, championMeta, itemMeta, augmentMeta }) {
  const [chosen, setChosen] = useState("");
  const entries = useMemo(() => {
    const ctx = { championNames: stats.champion_names || {}, traitNames: stats.trait_names || {} };
    const board = lineupUnits(comp, championMeta, itemMeta);
    const traits = new Set(board.flatMap(u => championMeta[u.id]?.traits || []));
    const sample = { ...comp, board, traits: comp.traits?.filter(t => traits.has(t.display || ctx.traitNames[t.name])) };
    return catalogue(augmentMeta, ctx)
      .filter(a => a.description && (!a.traits.length || a.traits.some(t => traits.has(t))))
      .map(aug => ({aug, ...fitScore(aug,sample,ctx)})).filter(x => x.score > 0)
      .sort((a,b) => b.score - a.score).slice(0,8);
  },[stats,comp,championMeta,itemMeta,augmentMeta]);
  const entry = entries.find(e => e.aug.id === chosen) || entries[0];
  const { roster } = unitGuide(view,championMeta,itemMeta);
  const plans = levelPlans({comp,view,championMeta});
  const carry = roster.find(u => u.carry);
  const holder = plans[0]?.holder;
  const targets = roster.filter(u => u.stars?.[3]?.pct >= .3 && view.lineup?.units.includes(u.id)).slice(0,3);
  const tank = roster.find(u => /tank/i.test(u.role) && view.lineup?.units.includes(u.id));
  const portrait = id => <ChampionButton key={id} unitId={id} name={championMeta[id]?.name}>
    <ChampionIcon src={championMeta[id]?.icon} name={championMeta[id]?.name} size={34} />
  </ChampionButton>;
  const name = id => championMeta[id]?.name;
  const transfer = carry && holder && holder !== carry.id;
  return <div className="gt-layout">
    <section>
      <h4 className="section-title">Augment Matches</h4>
      <p>Suggestions use effect text and this board’s units. Ranked games in this sample don’t report augment picks.</p>
      {entry ? <>
        <div className="gt-list">
          {entries.map(({aug}) => <EntryHover as="button" key={aug.id} kind="augments" id={aug.id} meta={aug} tap={false} aria-pressed={entry.aug.id === aug.id}
            onClick={() => setChosen(aug.id)}>
            <AugmentIcon plain name={aug.name} src={aug.icon} size={29} />
            <span>{aug.name}</span><ChevronRight size={13} />
          </EntryHover>)}
        </div>
        <article aria-live="polite">
          <strong><Sparkles size={15}/>{entry.aug.name}</strong>
          <p>{entry.aug.description}</p>
          <p className="gt-reason">{entry.reasons.join(" ")}</p>
          <Pairings kind="augments" id={entry.aug.id} />
        </article>
      </> : <article>No matching augment descriptions are available for this sample.</article>}
    </section>
    <section>
      <h4 className="section-title">Game Plan</h4>
      <BuildUnlocks rules={boardUnlocks(view.lineup?.units, carry?.id)} />
      {carry && <article>
        <strong>{transfer ? "Move Items to " : "Build Around "}{carry.name}</strong>
        <div>{transfer && <>{portrait(holder)}<ArrowRight size={15}/></>}{portrait(carry.id)}
          {carry.items.slice(0,3).map(i => <ItemIcon key={i.id} src={i.icon} name={i.name} size={26} meta={i.meta}/>)}
        </div>
        <p>{transfer ? "Use " + name(holder) + " for early damage. Swap once " + carry.name + " can take over and the items can move safely." :
          "Keep spare copies of " + carry.name + ". Choose from these popular items based on your components."}</p>
      </article>}
      {tank && <article>
        <strong>Protect Your Frontline</strong>
        <div>{portrait(tank.id)}{tank.items.slice(0,3).map(i => <ItemIcon key={i.id} src={i.icon} name={i.name} size={26} meta={i.meta}/>)}</div>
        <p>If your frontline falls before your carry can cast, prioritise upgrades and defensive items for {tank.name}.</p>
      </article>}
      <article>
        <strong>{targets.length ? "Reroll Targets" : "When to Spend"}</strong>
        {targets.length > 0 && <div>{targets.map(u => portrait(u.id))}</div>}
        <p>{targets.length ? "Scout for " + new Intl.ListFormat("en").format(targets.map(u => u.name)) +
          ". If others are holding copies, stop at two stars and spend on the next level." :
          "If you’re losing fights, roll for upgrades before buying XP. " + (view.lineup?.level >= 9 ?
            "Only push for level " + view.lineup.level + " after stabilising your board." :
            "Save gold again once your carry and main tank are upgraded.")}</p>
      </article>
    </section>
  </div>;
}
