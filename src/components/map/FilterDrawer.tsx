"use client";

import { useState } from "react";
import { Button, Chip } from "@/components/ui";
import type { Category } from "@/lib/data";
import { NO_FILTERS, type Filters } from "@/lib/mapData";

const SCORE_OPTIONS: { label: string; value: number | null }[] = [
  { label: "不限", value: null },
  { label: "8.0 以上", value: 8 },
  { label: "8.5 以上", value: 8.5 },
];

// Slides in from the right. Changes only apply when "顯示 N 個地方" is pressed.
export default function FilterDrawer({
  open,
  categories,
  initial,
  countFor,
  onApply,
  onClose,
}: {
  open: boolean;
  categories: Category[];
  initial: Filters;
  countFor: (f: Filters) => number;
  onApply: (f: Filters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Filters>(initial);
  const category = categories.find((c) => c.id === draft.categoryId);

  return (
    <div
      className={`absolute inset-0 z-30 overflow-clip ${open ? "" : "pointer-events-none"}`}
      aria-hidden={!open}
      inert={!open}
    >
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-ink/30 transition-opacity ${open ? "opacity-100" : "opacity-0"}`}
      />
      <aside
        role="dialog"
        aria-label="篩選"
        className={`absolute inset-y-0 right-0 flex w-[85%] flex-col bg-surface transition-transform duration-200 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 pt-6">
          <h2 className="font-serif text-xl font-bold">篩選</h2>
          <button onClick={onClose} className="min-h-11 min-w-11 text-sm text-muted">
            關閉
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="section-label mb-3">類別</p>
          <div className="mb-6 flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip
                key={c.id}
                dotColor={c.color_ring}
                selected={draft.categoryId === c.id}
                onClick={() =>
                  setDraft({
                    ...draft,
                    categoryId: draft.categoryId === c.id ? null : c.id,
                    subId: null,
                  })
                }
              >
                {c.name}
              </Chip>
            ))}
          </div>

          {category && (
            <>
              <p className="section-label mb-3">細項</p>
              <div className="mb-6 flex flex-wrap gap-2">
                {category.subcategories.map((s) => (
                  <Chip
                    key={s.id}
                    selected={draft.subId === s.id}
                    onClick={() => setDraft({ ...draft, subId: draft.subId === s.id ? null : s.id })}
                  >
                    {s.name}
                  </Chip>
                ))}
              </div>
            </>
          )}

          <p className="section-label mb-3">我的分數</p>
          <div className="flex flex-wrap gap-2">
            {SCORE_OPTIONS.map((o) => (
              <Chip
                key={o.label}
                selected={draft.minScore === o.value}
                onClick={() => setDraft({ ...draft, minScore: o.value })}
              >
                {o.label}
              </Chip>
            ))}
          </div>
        </div>

        <div className="flex gap-3 border-t border-divider px-5 py-4">
          <Button variant="secondary" onClick={() => setDraft(NO_FILTERS)}>
            清除
          </Button>
          <Button className="flex-1" onClick={() => onApply(draft)}>
            顯示 {countFor(draft)} 個地方
          </Button>
        </div>
      </aside>
    </div>
  );
}
