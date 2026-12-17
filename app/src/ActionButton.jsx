import React from "react";
import { HoverCard } from "./HoverCard.jsx";

// Use the same viewport-aware layer as recipes. Touch activates the command
// directly, and the accessible name stays available even without the hint.
export default function ActionButton({ hint, children, ...props }) {
  return <HoverCard as="button" type="button" tap={false} width="max-content" {...props}
    card={id => <span role="tooltip" id={id} className="action-hint">{hint || props["aria-label"]}</span>}>
    {children}
  </HoverCard>;
}
