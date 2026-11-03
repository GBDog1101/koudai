"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { SavedList, useSavedPlaces } from "@/components/ProfileExtras";
import ShareListSheet from "@/components/ShareListSheet";
import { Card, Chip, ScoreRing } from "@/components/ui";
import {
  RANKING_COLUMNS,
  loadCategories,
  normalizeRanking,
  type Category,
  type Ranking,
} from "@/lib/data";
import { compareRank, overallRank } from "@/lib/ranking";
import { createClient } from "@/lib/supabase/client";

export default function RankingsPage() {
  return (
    <Suspense fallback={<p className="text-muted">載入中…</p>}>
      <Rankings />
    </Suspense>
  );
}

function Rankings() {
  const router = useRouter();
  const params = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [logs, setLogs] = useState<Ranking[]>([]);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const saved = useSavedPlaces();
  const showSaved = params.get("view") === "saved";

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      const [cats, { data }] = await Promise.all([
        loadCategories(supabase),
        supabase.from("rankings").select(RANKING_COLUMNS).eq("user_id", auth.user?.id ?? ""),
      ]);
      setCategories(cats);
      setLogs((data ?? []).map(normalizeRanking));
      setLoading(false);
    })().catch(() => setLoading(false));
  }, []);

  const catId = Number(params.get("cat")) || categories[0]?.id;
  const subId = Number(params.get("sub")) || null;
  const category = categories.find((c) => c.id === catId);

  const subToCat = useMemo(() => {
    const m = new Map<number, number>();
    categories.forEach((c) => c.subcategories.forEach((s) => m.set(s.id, c.id)));
    return m;
  }, [categories]);
  const subName = (id: number) =>
    categories.flatMap((c) => c.subcategories).find((s) => s.id === id)?.name ?? "";

  // Category view: all subcategories mixed, sorted by score.
  // Subcategory view: in the user's ranked order.
  const rows = useMemo(() => {
    const inCat = logs.filter((l) => subToCat.get(l.subcategory_id) === catId);
    if (subId) {
      const inSub = inCat.filter((l) => l.subcategory_id === subId);
      return inSub.sort(compareRank).map((l) => ({ log: l, rank: overallRank(l, inSub) }));
    }
    const sorted = inCat.sort((a, b) => b.score - a.score);
    return sorted.map((l) => ({ log: l, rank: 1 + sorted.filter((o) => o.score > l.score).length }));
  }, [logs, subToCat, catId, subId]);

  function select(cat: number, sub: number | null) {
    router.replace(`/rankings?cat=${cat}${sub ? `&sub=${sub}` : ""}`, { scroll: false });
  }

  if (loading) return <p className="text-muted">載入中…</p>;

  return (
    <div>
      <header className="mb-5 flex items-center justify-between">
        <h1 className="font-serif text-2xl font-bold">我的排名</h1>
        {!showSaved && (
          <button
            onClick={() => setSharing(true)}
            disabled={!category || rows.length === 0}
            className="min-h-11 text-sm font-bold disabled:text-muted-2"
          >
            分享清單
          </button>
        )}
      </header>

      {/* 排名 / 想去 */}
      <div className="mb-5 flex gap-6 border-b border-divider" role="tablist">
        {[
          { label: "排名", active: !showSaved, href: `/rankings${catId ? `?cat=${catId}` : ""}` },
          { label: `想去 ${saved.items?.length ?? ""}`, active: showSaved, href: "/rankings?view=saved" },
        ].map((t) => (
          <button
            key={t.label}
            role="tab"
            aria-selected={t.active}
            onClick={() => router.replace(t.href, { scroll: false })}
            className={`-mb-px min-h-11 border-b-2 text-[15px] font-bold ${
              t.active ? "border-ink text-ink" : "border-transparent text-muted-2"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showSaved && saved.items && <SavedList items={saved.items} onRemove={saved.remove} />}
      {!showSaved && (
      <>

      {sharing && category && (
        <ShareListSheet
          categoryId={category.id}
          subId={subId}
          title={subId ? subName(subId) : category.name}
          onClose={() => setSharing(false)}
        />
      )}

      {/* Category tabs */}
      <div className="mb-4 flex rounded-full bg-surface p-1 shadow-[0_6px_20px_rgba(30,36,51,0.07)]">
        {categories.map((c) => {
          const count = logs.filter((l) => subToCat.get(l.subcategory_id) === c.id).length;
          const active = c.id === catId;
          return (
            <button
              key={c.id}
              onClick={() => select(c.id, null)}
              aria-pressed={active}
              className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium ${
                active ? "bg-ink text-white" : "text-ink"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: c.color_ring }} />
              {c.name}
              <span className={active ? "text-white/70" : "text-muted"}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Subcategory chips */}
      {category && (
        <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
          <Chip selected={!subId} onClick={() => select(category.id, null)}>
            全部
          </Chip>
          {category.subcategories.map((s) => (
            <Chip key={s.id} selected={s.id === subId} onClick={() => select(category.id, s.id)}>
              <span className="whitespace-nowrap">{s.name}</span>
            </Chip>
          ))}
        </div>
      )}

      {/* Ranked list */}
      {category && rows.length > 0 ? (
        <Card className="px-5">
          <ol>
            {rows.map(({ log, rank }) => (
              <li
                key={log.id}
                className="flex items-center gap-4 border-b border-divider py-4 last:border-0"
              >
                <span
                  className="w-6 text-center font-serif text-lg font-bold"
                  style={{ color: rank === 1 ? category.color_text : "var(--color-muted)" }}
                >
                  {rank}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[17px] font-bold">{log.place.name}</p>
                  <p className="truncate text-xs text-muted">
                    {[log.place.area, subName(log.subcategory_id)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <ScoreRing score={log.score} color={category.color_ring} size={44} />
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <Card className="p-6 text-center">
          <p className="text-muted">這裡還沒有地方。</p>
          <Link href="/log" className="mt-3 inline-flex min-h-11 items-center font-bold">
            去記錄 →
          </Link>
        </Card>
      )}
      </>
      )}
    </div>
  );
}
