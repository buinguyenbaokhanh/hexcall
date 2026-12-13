import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { useChampionPreview } from "./championPreview.js";
import { StatChip } from "./stats.jsx";
import { HoverCard } from "./HoverCard.jsx";
import "./item-recipe.css";

// Shared image-with-graceful-fallback avatars for champions, items and
// augments. Real art comes from the pipeline (Data Dragon icon URLs baked
// into the published stats); when a URL is missing or 404s -- which happens
// for TFT sets Data Dragon hasn't published art for yet -- these fall back to
// a small styled placeholder instead of a broken image icon.

export function ChampionIcon({ src, name, unitId, size = 24, className = "" }) {
  const { hover } = useChampionPreview(unitId, name);
  const [failed, setFailed] = useState(null);
  const broken = failed === src;
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  if (!src || broken) {
    return (
      <span
        className={`shrink-0 rounded-full flex items-center justify-center font-semibold select-none ${className}`}
        // --dim on --faint is 3.28:1, under the 4.5:1 this needs. The initial
        // is the only identification a unit has whenever Data Dragon hasn't
        // published its art yet, which is routine for the first days of a set.
        style={{ width: size, height: size, background: "var(--faint)", color: "var(--text)", fontSize: size * 0.42 }}
        aria-label={name} role="img" {...hover}
      >
        {initial}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={name || ""}
      {...hover}
      loading="lazy"
      onError={() => setFailed(src)}
      className={`shrink-0 rounded-full object-cover border ${className}`}
      style={{ width: size, height: size, borderColor: "var(--line)" }}
    />
  );
}

// Small icon used inside the tooltip's "combine" recipe row -- no nested
// tooltip of its own, just the picture.
export function MiniItemIcon({ src, name, size = 22 }) {
  const [failed, setFailed] = useState(null);
  const broken = failed === src;
  if (!src || broken) {
    return <span className="shrink-0 rounded inline-grid place-items-center" aria-hidden="true"
                 style={{ width: size, height: size, background: "var(--faint)", fontSize: size * .45 }}>{name?.[0] || "·"}</span>;
  }
  return (
    <img src={src} alt={name || ""} loading="lazy" onError={() => setFailed(src)}
         className="shrink-0 rounded border" style={{ width: size, height: size, borderColor: "var(--line)" }} />
  );
}

// Keep both parts, including duplicates such as the two vests in Bramble Vest.
export function ItemRecipe({ recipe }) {
  if (recipe?.length !== 2) return null;
  return (
    <span className="item-recipe">
      {recipe.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="recipe-plus">+</span>}
          <span className="recipe-part">
            <MiniItemIcon src={part.icon} name={part.name} size={28} />
            <span>{part.name}</span>
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

export function ItemIcon({ src, name, size = 20, className = "", meta = null }) {
  const [failed, setFailed] = useState(null);
  const broken = failed === src;
  const img = !src || broken ? (
    <span
      className={`shrink-0 rounded inline-grid place-items-center font-semibold ${className}`}
      style={{ width: size, height: size, background: "var(--faint)", fontSize: size * .45, lineHeight: 1 }}
      title={meta ? undefined : name}
    >{name?.[0] || "·"}</span>
  ) : (
    <img
      src={src}
      alt={name || ""}
      title={meta ? undefined : name}
      loading="lazy"
      onError={() => setFailed(src)}
      className={`shrink-0 rounded border ${className}`}
      style={{ width: size, height: size, borderColor: "var(--line)" }}
    />
  );

  if (!meta) return img;

  return (
    <HoverCard className="inline-flex item-hover" card={
        <>
          <span className="flex items-center gap-2 mb-1.5">
            <MiniItemIcon src={meta.icon || src} name={meta.name || name} size={26} />
            <span className="display text-[13px]" style={{ color: "var(--text)" }}>{meta.name || name}</span>
          </span>

          {meta.stats?.length > 0 && (
            <span className="flex flex-wrap gap-x-3 gap-y-1 mb-2 pb-2 border-b" style={{ borderColor: "var(--line)" }}>
              {meta.stats.map((s) => (
                <StatChip key={s.key || s.label} statKey={s.key} label={s.label} value={s.value} />
              ))}
            </span>
          )}

          {meta.description && (
            <span className="block text-[11.5px] leading-relaxed mb-2 whitespace-pre-line"
                  style={{ color: "var(--text)", opacity: 0.85 }}>
              {meta.description}
            </span>
          )}

          <ItemRecipe recipe={meta.recipe} />
        </>
      }>
      {img}
    </HoverCard>
  );
}

export function AugmentIcon({ src, name, size = 24, className = "" }) {
  const [failed, setFailed] = useState(null);
  const broken = failed === src;
  if (!src || broken) {
    return (
      <span
        className={`shrink-0 rounded flex items-center justify-center ${className}`}
        style={{
          width: size, height: size,
          background: "color-mix(in srgb, var(--accent) 16%, transparent)",
          border: "1px solid color-mix(in srgb, var(--accent) 50%, transparent)",
        }}
        title={name}
      >
        <Sparkles size={Math.round(size * 0.55)} style={{ color: "var(--accent)" }} />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={name || ""}
      title={name}
      loading="lazy"
      onError={() => setFailed(src)}
      className={`shrink-0 rounded border ${className}`}
      style={{ width: size, height: size, borderColor: "var(--line)" }}
    />
  );
}

// Comp signatures look like "Anima5_Duelist2 :: TFT17_Fiora" -- the part
// after " :: " is the carry's raw champion id, usable as a champion_icons key.
export function carryIdFromSig(sig = "") {
  const idx = sig.indexOf(" :: ");
  return idx === -1 ? null : sig.slice(idx + 4);
}
