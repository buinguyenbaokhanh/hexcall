import { createContext, useContext, useRef } from "react";

// One preview per app. A portrait inside a link or an existing control can
// still offer a preview without taking over the parent’s click or tap.
export const ChampionContext = createContext(null);

export function useChampionPreview(unitId, name, unit) {
  const actions = useContext(ChampionContext);
  const hovered = useRef(null);
  if (!unitId || !actions) return {};
  const inspect = (e, pinned = false, point) => actions.show({
    anchor: e.currentTarget, unitId, name, unit, pinned,
  }, point);
  return {
    dismiss: actions.close,
    hover: {
      "data-champion-id": unitId,
      // Loading a guide can put a new portrait under a stationary cursor.
      // Only actual pointer motion should open a card and take over Escape.
      onPointerMove: (e) => {
        if (e.pointerType === "touch") return;
        if (e.target.closest(".comp-gear .item-hover")) {
          hovered.current = null;
          actions.leave();
          return;
        }
        if (hovered.current === unitId) return;
        if (inspect(e, false, { x: e.clientX, y: e.clientY })) hovered.current = unitId;
      },
      onPointerLeave: () => {
        hovered.current = null;
        actions.leave();
      },
    },
    button: {
      onFocus: (e) => { if (e.currentTarget.matches(":focus-visible")) inspect(e); },
      onBlur: actions.leave,
      onClick: (e) => {
        e.stopPropagation();
        inspect(e, true);
      },
    },
  };
}
