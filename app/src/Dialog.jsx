import React, { useId, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";

// Native modal focus containment, Escape and focus restoration. Keep the
// header visible even when a long build guide needs to scroll.
export default function Dialog({ title, onClose, actions, children, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-modal="true" aria-labelledby={titleId}
            className={`hc-dialog${wide ? " wide" : ""}`} onCancel={(event) => { event.stopPropagation(); onClose(); }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog-inner">
        <header>
          <h2 id={titleId}>{title}</h2>
          {actions}
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X size={19} /></button>
        </header>
        <div className="dialog-body scroll-thin">{children}</div>
      </div>
    </dialog>
  );
}
