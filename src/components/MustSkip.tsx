"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

// 必點 (must-order) and 避雷 (skip / watch out for): green and orange, everywhere they appear.
export const MUST_LOOK = { label: "必點", bg: "#E4EFE8", fg: "#2E6E4E" };
export const SKIP_LOOK = { label: "避雷", bg: "#F8E9DA", fg: "#9C5F12" };
export const MAX_MUST = 5;
export const MAX_SKIP = 3;

function Tag({ look }: { look: typeof MUST_LOOK }) {
  return (
    <span
      className="mr-2 inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-none"
      style={{ background: look.bg, color: look.fg }}
    >
      {look.label}
    </span>
  );
}

/** Read-only lines: 「必點 豚骨拉麵、煎餃」 and 「避雷 奶茶太甜」. Renders nothing when both are empty. */
export function MustSkipLines({ must, skip, className = "" }: { must: string[]; skip: string[]; className?: string }) {
  if (!must.length && !skip.length) return null;
  return (
    <div className={`flex flex-col gap-1 text-sm ${className}`}>
      {must.length > 0 && (
        <p className="flex items-start">
          <Tag look={MUST_LOOK} />
          <span>{must.join("、")}</span>
        </p>
      )}
      {skip.length > 0 && (
        <p className="flex items-start">
          <Tag look={SKIP_LOOK} />
          <span>{skip.join("、")}</span>
        </p>
      )}
    </div>
  );
}

/** Editable list of short tags for the visit form. Adding a name here removes it from the other list. */
export function MustSkipInput({
  look,
  items,
  max,
  placeholder,
  hint,
  onAdd,
  onRemove,
}: {
  look: typeof MUST_LOOK;
  items: string[];
  max: number;
  placeholder: string;
  hint: string;
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
}) {
  const [text, setText] = useState("");

  function add() {
    const name = text.trim().replace(/\s+/g, " ").slice(0, 40);
    if (name && !items.includes(name) && items.length < max) onAdd(name);
    setText("");
  }

  return (
    <div className="mt-5">
      <p className="mb-2 flex items-center gap-2">
        <span
          className="rounded-md px-2 py-0.5 text-xs font-bold"
          style={{ background: look.bg, color: look.fg }}
        >
          {look.label}
        </span>
        <span className="text-xs text-muted">{hint}</span>
      </p>
      {items.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {items.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onRemove(d)}
              aria-label={`移除 ${d}`}
              className="flex min-h-11 items-center gap-2 rounded-full px-4 text-sm"
              style={{ background: look.bg, color: look.fg }}
            >
              {d} <span className="opacity-60">✕</span>
            </button>
          ))}
        </div>
      )}
      {items.length < max && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={40}
            placeholder={placeholder}
            aria-label={look.label}
            className="min-h-12 min-w-0 flex-1 rounded-full border border-hairline px-5 outline-none focus:border-ink"
          />
          <Button type="submit" variant="secondary" disabled={!text.trim()}>
            加入
          </Button>
        </form>
      )}
    </div>
  );
}
