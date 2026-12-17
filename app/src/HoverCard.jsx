import React, { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChampionContext } from "./championPreview.js";

const GAP = 8;
const clamp = (pos, limit) => Math.max(GAP, Math.min(pos, limit - GAP));

// Keep tall previews beside the pointer when there isn't room above or below.
// The portal escapes scrolling tables, but stays in the nearest modal's layer.
export function HoverCard({ children, card, width = 360, className = "", as: Tag = "span",
                            tap = true, ...props }) {
  const [open, show] = useState(false);
  const champions = useContext(ChampionContext);
  const touch = open === "touch";
  const anchor = useRef(null);
  const panel = useRef(null);
  const pending = useRef(null);
  const leaving = useRef(null);
  const id = useId();
  const active = open && !!card;

  // Crossing a row on the way to a champion's preview should not replace
  // that preview with a recipe. Stop over an item to inspect it instead.
  function hover(e) {
    if (open || e.pointerType === "touch") return;
    clearTimeout(pending.current);
    if (champions?.movingToCard(e.currentTarget, { x: e.clientX, y: e.clientY })) {
      pending.current = setTimeout(() => show(true), 150);
    } else show(true);
  }
  // Allow crossing the gap to the disclosure. Moving directly to another
  // icon still replaces this card immediately.
  function stay() {
    clearTimeout(leaving.current);
    if (anchor.current?.closest(".champion-preview")) champions?.stay();
  }
  function leave(e) {
    clearTimeout(pending.current);
    if (e.pointerType === "touch") return;
    clearTimeout(leaving.current);
    if (panel.current?.querySelector("button")) leaving.current = setTimeout(() => show(false), 180);
    else show(false);
  }
  useLayoutEffect(() => () => {
    clearTimeout(pending.current);
    clearTimeout(leaving.current);
  }, []);

  useLayoutEffect(() => {
    if (!active) return;
    const el = anchor.current, tip = panel.current;
    champions?.dismissPreview(el);
    // Choose the side using the summary. Growing the results should never
    // move the card out from under the pointer that just opened them.
    let side;
    function place() {
      const a = el.getBoundingClientRect();
      const above = a.top - GAP * 2, below = innerHeight - a.bottom - GAP * 2;
      // Leave the full row of touch targets available to switch items.
      // Long pairings scroll inside the card, with the recipe at the top.
      const w = tip.offsetWidth;
      if (!side) {
        const beside = !touch && Math.max(above, below) < tip.scrollHeight + 2
          && Math.max(a.left, innerWidth - a.right) >= w + GAP * 2;
        side = beside ? "beside" : above >= below ? "above" : "below";
      }
      tip.style.maxHeight = side === "beside" ? "" : Math.max(above, below) + "px";
      const h = tip.offsetHeight;
      let x = a.left + (a.width - w) / 2;
      let y = side === "above" ? a.top - h - GAP : a.bottom + GAP;
      if (side === "beside") {
        x = innerWidth - a.right >= w + GAP * 2 ? a.right + GAP : a.left - w - GAP;
        y = a.top + (a.height - h) / 2;
      }
      tip.style.left = clamp(x, innerWidth - w) + "px";
      tip.style.top = clamp(y, innerHeight - h) + "px";
    }
    function resize() {
      side = null;
      place();
    }
    function outside(e) {
      if (tip.contains(e.target) || el.contains(e.target)) return;
      if (e.type !== "pointermove" || e.target.closest?.("[data-hover-anchor], .champion-trigger")) show(false);
    }
    // The disclosure lives in a portal. Tab to it from the trigger, then
    // resume the original tab order, including inside a modal.
    function tab(e) {
      if (e.key !== "Tab") return;
      if (tip.contains(e.target)) {
        if (e.shiftKey) e.preventDefault();
        el.focus({ preventScroll: true });
      } else if (!e.shiftKey && tip.querySelector("button")) {
        e.preventDefault();
        tip.querySelector("button").focus();
      }
    }
    function scroll(e) {
      const content = tip.querySelector("button") ? tip.firstElementChild : tip;
      if (content.scrollHeight <= content.clientHeight || e.ctrlKey) return;
      const delta = e.type === "wheel" ? e.deltaY : { PageUp: -content.clientHeight, PageDown: content.clientHeight }[e.key];
      if (!delta) return;
      e.preventDefault();
      content.scrollTop += delta;
    }
    function escape(e) {
      if (e.key === "Escape") {
        if (!tip.querySelector(".action-hint")) {
          e.preventDefault();
          e.stopPropagation();
        }
        if (tip.contains(document.activeElement)) el.focus({ preventScroll: true });
        show(false);
      }
    }
    const observer = new ResizeObserver(place);
    observer.observe(tip);
    el.addEventListener("wheel", scroll, { passive: false });
    el.addEventListener("keydown", scroll);
    el.addEventListener("keydown", tab);
    tip.addEventListener("keydown", tab);
    tip.addEventListener("keydown", scroll);
    place();
    document.addEventListener("focusin", outside, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("pointermove", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", scroll);
      clearTimeout(leaving.current);
      el.removeEventListener("keydown", scroll);
      el.removeEventListener("keydown", tab);
      tip.removeEventListener("keydown", tab);
      tip.removeEventListener("keydown", scroll);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("pointermove", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", resize);
    };
  }, [active, touch, champions]);

  return (
    <Tag {...props} ref={anchor} className={className} aria-describedby={active ? id : props["aria-describedby"]}
         data-hover-anchor="" onPointerEnter={stay} onPointerMove={hover}
         onClick={e => {
           if (!tap) show(false);
           else if (e.detail === 0 && Tag === "button") show(true);
           props.onClick?.(e);
         }}
         onPointerLeave={leave}
         onPointerUp={e => {
           if (!tap || e.pointerType !== "touch") return;
           // An icon within an action (e.g. Add Component) is only a hover
           // preview. Touch should perform the enclosing action once.
           if (e.currentTarget.parentElement.closest("button, a[href], [role=button]")) return;
           show(v => v ? false : "touch");
         }}
         onFocus={e => { if (e.target.matches(":focus-visible")) { stay(); show(true); } }}
         onBlur={e => {
           if (!panel.current?.contains(e.relatedTarget) && e.relatedTarget !== anchor.current) show(false);
         }}>
      {children}
      {active && createPortal(
        <span ref={panel} className="hc-tooltip scroll-thin" data-touch={touch || undefined}
              onPointerEnter={stay}
              style={{ width }} onMouseDown={e => e.preventDefault()} onClick={e => e.stopPropagation()}
              onPointerUp={e => e.stopPropagation()}>
          {card(id)}
        </span>, anchor.current.closest("dialog") || document.body,
      )}
    </Tag>
  );
}
