"use client";

import { useMemo, useState } from "react";
import { Chip } from "@/components/ui";
import { cleanSubName, type Category, type Subcategory } from "@/lib/data";

const SHOWN = 8;
const MAX_NAME = 12;

/**
 * 細項 in the 記錄 sheet: a few likely chips (the app's guess, the ones you use most, then
 * popular built-in ones), plus a search box over every 細項 in the category.
 * If nothing matches, 「＋ 新增」 adds the typed name for everyone.
 */
export default function SubcategoryPicker({
  category,
  selectedId,
  guessId,
  usedCounts,
  onSelect,
  onCreate,
}: {
  category: Category;
  selectedId: number | null;
  guessId: number | null;
  /** How many places you've ranked in each 細項 (id → count). */
  usedCounts: Map<number, number>;
  onSelect: (id: number) => void;
  onCreate: (name: string) => Promise<Subcategory>;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const subs = category.subcategories;
  const byId = useMemo(() => new Map(subs.map((s) => [s.id, s])), [subs]);

  const suggested = useMemo(() => {
    const ids: number[] = [];
    const add = (id: number | null | undefined) => {
      if (id && byId.has(id) && !ids.includes(id)) ids.push(id);
    };
    add(guessId);
    [...usedCounts]
      .filter(([id]) => byId.has(id))
      .sort((a, b) => b[1] - a[1])
      .forEach(([id]) => add(id));
    subs.filter((s) => !s.created_by && s.name !== "其他").forEach((s) => add(s.id));
    const out = ids.slice(0, SHOWN);
    if (selectedId && !out.includes(selectedId)) out.unshift(selectedId);
    return out.map((id) => byId.get(id)!);
  }, [byId, guessId, usedCounts, subs, selectedId]);

  const q = cleanSubName(query);
  const matches = q ? subs.filter((s) => cleanSubName(s.name).includes(q)).slice(0, 12) : [];
  const exact = subs.some((s) => cleanSubName(s.name) === q);
  const canAdd = q.length > 0 && q.length <= MAX_NAME && !exact && q !== "其他";

  function pick(id: number) {
    onSelect(id);
    setQuery("");
    setError("");
  }

  async function add() {
    setBusy(true);
    setError("");
    try {
      const sub = await onCreate(q);
      pick(sub.id);
    } catch {
      setError("沒有新增成功,請再試一次。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {(q ? matches : suggested).map((s) => (
          <Chip key={s.id} selected={s.id === selectedId} onClick={() => pick(s.id)}>
            {s.name}
          </Chip>
        ))}
        {canAdd && (
          <Chip selected={false} onClick={add}>
            {busy ? "新增中…" : `＋ 新增「${q}」`}
          </Chip>
        )}
      </div>
      {q.length > MAX_NAME && (
        <p className="mt-2 text-xs text-muted">細項名稱最多 {MAX_NAME} 個字。</p>
      )}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (matches.length === 1) pick(matches[0].id);
          else if (canAdd && !busy) add();
        }}
        placeholder={`搜尋或新增${category.name}細項,例如 ${category.name === "美食" ? "牛肉麵" : (subs[0]?.name ?? "")}`}
        aria-label="搜尋或新增細項"
        maxLength={20}
        className="mt-3 min-h-11 w-full rounded-full border border-hairline px-4 text-sm outline-none focus:border-ink"
      />
      {error && <p className="mt-2 text-sm text-accent">{error}</p>}
    </div>
  );
}
