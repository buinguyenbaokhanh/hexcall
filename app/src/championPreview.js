import { createContext, useContext, useRef } from "react";

// One preview per app. A portrait inside a link or an existing control can
// still offer a preview without taking over the parent’s click or tap.
export const ChampionContext = createContext(null);

export function useChampionPreview(unitId, name, unit) {
  const actions = useContext(ChampionContext);
  const hovered = useRef(null);
  if (!unitId || !actions) return {};
  const inspect = (e, pinned = false) => actions.show({
    anchor: e.currentTarget, unitId, name, unit, pinned,
  });
  return {
    dismiss: actions.close,
    hover: {
      "data-champion-id": unitId,
      // Loading a guide can put a new portrait under a stationary cursor.
      // Only actual pointer motion should open a card and take over Escape.
      onPointerMove: (e) => {
        if (e.pointerType === "touch" || hovered.current === unitId) return;
        hovered.current = unitId;
        inspect(e);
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
