import React, { useState } from "react";
import { ArrowRight, ChevronDown, LockKeyhole, RotateCcw } from "lucide-react";
import { boardUnlocks, collabCandidate, collabSetup, SMEECH, SONA, unlockFor } from "./unlocks.js";
import { collabOptions } from "./collabGroups.js";
import { unlockSetup } from "./unlockSetups.js";
import "./unlock-plan.css";

function CollabSteps({ band, level, base, catalogue, preview, selected }) {
  const [picks, setTrio] = useState(selected || ["", "", ""]);
  const trio = picks.map(id => collabCandidate(id, level, catalogue) ? id : "");
  const lineup = collabSetup(trio, level, base, catalogue, base.includes("DA_Alune19"));
  const eligible = collabOptions();
  const choices = Object.entries(catalogue).filter(([id]) => eligible.has(id) && collabCandidate(id, level, catalogue))
    .sort(([,a], [,b]) => a.cost - b.cost || a.name.localeCompare(b.name));
  const allowed = trio.map((_, i) => collabOptions(trio.filter((id, j) => id && j !== i)));
  return <>
    <ol className="unlock-steps">
      <li><strong>Start early.</strong> Field 3 different champions tagged Collab in this lobby. Look for 1- and 2-costs first.</li>
      <li><strong>Build Inspiration.</strong> Each member must deal or take damage 8 times. Each counts once per player fight. Three members need at least 7 fights.</li>
      <li><strong>At 20/20</strong> on Sona’s quest, you can replace the trio even before level 10. The reward every 7 Inspirations is separate.</li>
      <li><strong>Buy Sona.</strong> Once you have both level 10 and 20 Inspirations, reserve 7 gold for her in the next shop.</li>
      {band && <li><strong>Choose {band}.</strong> Field Sona and select {band} with Producer. She joins Ahri and Leona. Their combined stars unlock songs.</li>}
    </ol>
    {preview && choices.length >= 3 && <details className="collab-picker">
      <summary>Plan With My Collab Champions <ChevronDown size={15} aria-hidden /></summary>
      <p>Choose tagged champions you own for level {level}. Each pick narrows the list to compatible Collab groups. Check the tags in your game.</p>
      <div>{trio.map((id, i) => <select key={i} value={id} aria-label={"Collab champion " + (i + 1)}
        onChange={e => setTrio(trio.map((v, j) => j === i ? e.target.value : v))}>
        <option value="">Choose {i + 1}</option>
        {choices.filter(([key]) => allowed[i].has(key) || trio.includes(key)).map(([key, unit]) => <option key={key} value={key}
          disabled={key !== id && trio.includes(key)}>
          {unit.cost}g · {unlockFor(key)?.name || unit.name}
        </option>)}
      </select>)}</div>
      {!!trio.filter(Boolean).length && <button type="button" className="clear-collab" onClick={() => setTrio(["", "", ""])}>Clear Picks</button>}
      <button type="button" disabled={!lineup} onClick={() => preview(SONA, lineup)}>
        Preview Collab Board <ArrowRight size={14} aria-hidden />
      </button>
    </details>}
  </>;
}

// When browsing earlier levels, surface the destination's quests in time
// to start them. Later swaps and custom boards use their own exact IDs.
export default function UnlockPlan({ ids, target, carry, level, championMeta, setup, preview, restore, plans }) {
  const rules = boardUnlocks([...ids, ...target], carry);
  if (!rules.length) return null;
  const goal = target.length ? target : ids;
  const band = goal.includes("DA_19_Ahri") && goal.includes("DA_Leona19") ? "K/DA" : null;
  return <section className="unlock-plan" aria-label="Champion Unlocks">
    <header><LockKeyhole size={15} aria-hidden /><h4>Champion Unlocks</h4>
      {setup && <button type="button" onClick={restore}><RotateCcw size={14} aria-hidden />Return to Guide</button>}
    </header>
    {rules.map(rule => {
      const onBoard = ids.includes(rule.id);
      const sona = rule.id === SONA;
      const smeech = rule.id === SMEECH;
      const prep = !setup && preview && unlockSetup(rule.id, goal, championMeta);
      return <details key={rule.id} open={setup ? setup === rule.id : sona || rule === rules[0]}>
        <summary>
          <span><strong>{rule.name}</strong>
            {!onBoard && <small>Later</small>}
            {onBoard && level < rule.level && <small>Below unlock level</small>}
            {rule.requirement}
          </span>
          <ChevronDown size={15} aria-hidden />
        </summary>
        <div className="unlock-hint">
          {sona ? <CollabSteps {...{ level, band, preview }} catalogue={championMeta} base={goal}
            selected={setup === SONA ? ids.slice(0, 3) : null} /> : <p>{rule.hint}</p>}
          {smeech && <p>One 12-gold setup uses Kayn, Neeko, Olaf, Varus, Yunara, Ziggs, Annie, Camille and Lux. Restore your team after the unlock.</p>}
          {prep && plans?.some(p => p.level === prep.level) &&
            <button type="button" onClick={() => preview(rule.id, prep.ids)}>
              {smeech ? "Preview 9-Trait Board" : "Preview " + rule.name + " Setup"} <ArrowRight size={14} aria-hidden />
            </button>}
        </div>
      </details>;
    })}
    <footer>Check the far-right shop slot on your next roll after each unlock.</footer>
  </section>;
}
