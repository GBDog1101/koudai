"use client";

import { useEffect, useState } from "react";
import { TIERS } from "@/lib/ranking";
import {
  TIER_COLORS,
  TIER_PACKS,
  onTierPackChange,
  setTierPack,
  storedTierPack,
  type Tier,
  type TierPack,
} from "@/lib/tiers";

/** The current label pack (S/A/B/C/D or the meme words). Updates when changed in 我的. */
export function useTierPack(): TierPack {
  const [pack, setPack] = useState<TierPack>("classic");
  useEffect(() => {
    setPack(storedTierPack());
    return onTierPackChange(setPack);
  }, []);
  return pack;
}

/** A tier stamp: a rounded square in the tier's color with its label. */
export function TierBadge({ tier, size = 48 }: { tier: Tier | null; size?: number }) {
  const pack = useTierPack();
  if (!tier) {
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-[30%] border border-hairline bg-surface font-serif font-bold text-muted"
        style={{ width: size, height: size, fontSize: size * 0.4 }}
      >
        –
      </div>
    );
  }
  const label = TIER_PACKS[pack].labels[tier];
  const c = TIER_COLORS[tier];
  const scale = label.length === 1 ? 0.52 : label.length === 2 ? 0.34 : 0.27;
  return (
    <div
      role="img"
      aria-label={`${label}${pack === "classic" ? " 級" : ""}`}
      className="flex shrink-0 items-center justify-center rounded-[30%] font-serif font-bold leading-none"
      style={{
        width: size,
        height: size,
        background: c.bg,
        color: c.fg,
        border: `1.5px solid ${c.border}`,
        fontSize: size * scale,
        transform: tier === "S" ? "rotate(-4deg)" : undefined,
      }}
    >
      {label}
    </div>
  );
}

/** 我的 → 評級標籤: choose which words the tiers show. Saved on this device. */
export function TierPackPicker() {
  const current = useTierPack();
  return (
    <div className="mt-6 rounded-[22px] bg-surface p-6 shadow-[0_6px_20px_rgba(30,36,51,0.07)]">
      <p className="section-label">評級標籤</p>
      <p className="mt-1 text-sm text-muted">只改變你看到的字,排名本身不會變。</p>
      <div className="mt-4 flex flex-col gap-3" role="radiogroup" aria-label="評級標籤">
        {(Object.keys(TIER_PACKS) as TierPack[]).map((id) => {
          const on = id === current;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTierPack(id)}
              className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left ${
                on ? "border-ink" : "border-hairline"
              }`}
            >
              <span className="flex flex-wrap gap-1.5">
                {TIERS.map((t) => (
                  <span
                    key={t}
                    className="rounded-md px-1.5 font-serif text-sm font-bold leading-6"
                    style={{ background: TIER_COLORS[t].bg, color: TIER_COLORS[t].fg, border: `1px solid ${TIER_COLORS[t].border}` }}
                  >
                    {TIER_PACKS[id].labels[t]}
                  </span>
                ))}
              </span>
              <span
                className={`h-5 w-5 shrink-0 rounded-full border-2 ${on ? "border-ink bg-ink" : "border-hairline"}`}
                aria-hidden
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
