import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP = 8;
const clamp = (pos, limit) => Math.max(GAP, Math.min(pos, limit - GAP));

// Keep tall previews beside the pointer when there isn't room above or below.
// The portal escapes scrolling tables, but stays in the nearest modal's layer.
export function HoverCard({ children, card, width = 360, className = "", as: Tag = "span",
                            tap = true, ...props }) {
  const [open, show] = useState(false);
  const anchor = useRef(null);
  const panel = useRef(null);
  const id = useId();
  const active = open && !!card;

  useLayoutEffect(() => {
    if (!active) return;
    const el = anchor.current, tip = panel.current;
    function place() {
      const a = el.getBoundingClientRect();
      const w = tip.offsetWidth, h = tip.offsetHeight;
      const above = a.top - GAP * 2, below = innerHeight - a.bottom - GAP * 2;
      let x = a.left + (a.width - w) / 2;
      let y = above >= h || above >= below ? a.top - h - GAP : a.bottom + GAP;
      if (Math.max(above, below) < h && Math.max(a.left, innerWidth - a.right) >= w + GAP * 2) {
        x = innerWidth - a.right >= w + GAP * 2 ? a.right + GAP : a.left - w - GAP;
        y = a.top + (a.height - h) / 2;
      }
      tip.toggleAttribute("data-scroll", tip.scrollHeight > tip.clientHeight);
      tip.style.left = clamp(x, innerWidth - w) + "px";
      tip.style.top = clamp(y, innerHeight - h) + "px";
    }
    function outside(e) {
      if (!tip.contains(e.target) && !el.contains(e.target)) show(false);
    }
    // Most cards let the pointer pass through so adjacent icons remain easy
    // to scan. A short window may need a wheel or the keyboard to read more.
    function scroll(e) {
      if (!tip.hasAttribute("data-scroll") || e.ctrlKey) return;
      const delta = e.type === "wheel" ? e.deltaY : { PageUp: -tip.clientHeight, PageDown: tip.clientHeight }[e.key];
      if (!delta) return;
      e.preventDefault();
      tip.scrollTop += delta;
    }
    function escape(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        show(false);
      }
    }
    const observer = new ResizeObserver(place);
    observer.observe(tip);
    el.addEventListener("wheel", scroll, { passive: false });
    el.addEventListener("keydown", scroll);
    place();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("pointermove", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", scroll);
      el.removeEventListener("keydown", scroll);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("pointermove", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", place);
    };
  }, [active]);

  return (
    <Tag {...props} ref={anchor} className={className} aria-describedby={active ? id : props["aria-describedby"]}
         onPointerMove={e => { if (!open && e.pointerType !== "touch") show(true); }}
         onClick={e => { if (!tap) show(false); props.onClick?.(e); }}
         onPointerLeave={e => { if (e.pointerType !== "touch") show(false); }}
         onPointerUp={e => { if (tap && e.pointerType === "touch") show(v => !v); }}
         onFocus={e => { if (e.target.matches(":focus-visible")) show(true); }}
         onBlur={() => show(false)}>
      {children}
      {active && createPortal(
        <span ref={panel} id={id} role="tooltip" className="hc-tooltip scroll-thin"
              style={{ width }} onClick={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
          {card}
        </span>, anchor.current.closest("dialog") || document.body,
      )}
    </Tag>
  );
}
