import ActionButton from "./ActionButton.jsx";
import React from "react";
import { ArrowUpRight, Minus, Sparkles, Trash2, Undo2 } from "lucide-react";
import { ItemIcon } from "./icons.jsx";
import { advisorLink } from "./Navigation.jsx";
import { adjustCounts } from "./inventory.js";
import "./ranked-inventory.css";

export default function RankedInventory({ inventory, itemMeta, stats, targetSig, onNavigate }) {
  const { components, have, built, commit, canUndo, undo } = inventory;
  const ready = components.length > 0;
  const held = components.filter(part => have[part.id]);
  const count = held.reduce((total, part) => total + have[part.id], 0);
  const finished = Object.keys(built).map(id => ({
    id, name: itemMeta[id]?.name || stats.item_names?.[id] || id,
    icon: itemMeta[id]?.icon || stats.item_icons?.[id],
  }));

  // Use the Advisor's undo snapshot and leave its comparison target intact.
  function edit(part, delta) {
    commit(adjustCounts(have, [part], delta), built);
  }

  return <section className="ranked-inventory" aria-label="Components">
    <div className="ri-header">
      <h3>Components <span aria-live="polite">{ready ? count : "–"}</span></h3>
      <button type="button" disabled={!ready || !canUndo} onClick={undo}>
        <Undo2 size={14} aria-hidden />Undo
      </button>
      <ActionButton type="button" aria-label="Clear Items" hint="Clear Components and Built Items"
          disabled={!ready || (!count && !finished.length)} onClick={() => commit({}, {})}>
        <Trash2 size={14} aria-hidden />
      </ActionButton>
    </div>
    {ready ? <>
      <div className="ri-parts">
        {components.map(part => <button type="button" key={part.id}
            aria-label={"Add " + part.name} aria-description={(have[part.id] || 0) + " held"}
            title={"Add " + part.name} data-held={have[part.id] || undefined} onClick={() => edit(part, 1)}>
          <ItemIcon plain name={part.name} src={part.icon} size={25} />
          <span>{part.short}</span>
          {!!have[part.id] && <b>{have[part.id]}</b>}
        </button>)}
      </div>
      {!!(count || finished.length) && <div className="ri-remove" role="group" aria-label="Remove One Copy">
        {held.map(part => <button type="button" key={part.id} aria-label={"Remove " + part.name}
            title={"Remove " + part.name} onClick={() => edit(part, -1)}>
          <Minus size={13} aria-hidden />{part.short}{have[part.id] > 1 && " × " + have[part.id]}
        </button>)}
        {finished.map(item => <button type="button" key={item.id} aria-label={"Remove Built " + item.name}
            title={"Remove Built " + item.name} onClick={() => commit(have, adjustCounts(built, [item], -1))}>
          <Minus size={13} aria-hidden /><ItemIcon plain name={item.name} src={item.icon} size={20} />
          ×{built[item.id]}
        </button>)}
      </div>}
    </> : <p role="status">Component data unavailable. Your inventory is unchanged.</p>}
    <a className="ri-advisor" href={advisorLink(targetSig)} onClick={() => onNavigate?.()}>
      <Sparkles size={14} aria-hidden />Build Advisor<ArrowUpRight size={14} aria-hidden />
    </a>
  </section>;
}
