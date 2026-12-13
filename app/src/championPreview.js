import { createContext, useContext } from "react";

// One preview per app. A portrait inside a link or an existing control can
// still offer a preview without taking over the parent’s click or tap.
export const ChampionContext = createContext(null);

export function useChampionPreview(unitId, name, unit) {
  const actions = useContext(ChampionContext);
  if (!unitId || !actions) return {};
  const inspect = (e, pinned = false) => actions.show({
    anchor: e.currentTarget, unitId, name, unit, pinned, pointer: e.type === "pointerenter",
  });
  return {
    dismiss: actions.close,
    hover: {
      "data-champion-id": unitId,
      onPointerEnter: (e) => { if (e.pointerType !== "touch") inspect(e); },
      onPointerLeave: actions.leave,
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
