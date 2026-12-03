"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { SavedList, useSavedPlaces } from "@/components/ProfileExtras";
import ShareListSheet from "@/components/ShareListSheet";
import { TierBadge } from "@/components/TierBadge";
import { Card, Chip } from "@/components/ui";
import {
  RANKING_COLUMNS,
  loadCategories,
  normalizeRanking,
  type Category,
  type Ranking,
} from "@/lib/data";
import { createList, loadLists, type ListSummary } from "@/lib/lists";
import { compareRank, overallRank } from "@/lib/ranking";
import { createClient } from "@/lib/supabase/client";

// 口袋 (My lists): 去過 · 想去 · 排名 · 清單
type Tab = "went" | "want" | "rank" | "lists";

export default function PocketPage() {
  return (
    <Suspense fallback={<p className="text-muted">載入中…</p>}>
      <Pocket />
    </Suspense>
  );
}

function Pocket() {
  const router = useRouter();
  const params = useSearchParams();
  const tab: Tab = (["went", "want", "rank", "lists"] as Tab[]).find((t) => t === params.get("tab")) ?? "went";
  const [categories, setCategories] = useState<Category[]>([]);
  const [rankings, setRankings] = useState<Ranking[]>([]);
  const [loading, setLoading] = useState(true);
  const saved = useSavedPlaces();
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [me, setMe] = useState("");

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      setMe(auth.user?.id ?? "");
      const [cats, { data }, allLists] = await Promise.all([
        loadCategories(supabase),
        supabase.from("rankings").select(RANKING_COLUMNS).eq("user_id", auth.user?.id ?? ""),
        loadLists(supabase),
      ]);
      setLists(allLists);
      setCategories(cats);
      setRankings((data ?? []).map(normalizeRanking));
      setLoading(false);
    })().catch(() => setLoading(false));
  }, []);

  const tabs: { id: Tab; label: string; count: number | null }[] = [
    { id: "went", label: "去過", count: rankings.length },
    { id: "want", label: "想去", count: saved.items?.length ?? null },
    { id: "rank", label: "排名", count: null },
    { id: "lists", label: "清單", count: lists?.length ?? null },
  ];

  return (
    <div>
      <h1 className="mb-4 font-serif text-2xl font-bold">口袋</h1>

      {/* Segmented tabs */}
      <div className="mb-5 flex rounded-full bg-surface p-1 shadow-[0_6px_20px_rgba(30,36,51,0.07)]" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => router.replace(`/pocket?tab=${t.id}`, { scroll: false })}
            className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-bold ${
              tab === t.id ? "bg-ink text-white" : "text-ink"
            }`}
          >
            {t.label}
            {t.count !== null && (
              <span className={`font-medium ${tab === t.id ? "text-white/70" : "text-muted"}`}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-muted">載入中…</p>
      ) : tab === "went" ? (
        <WentList rankings={rankings} categories={categories} />
      ) : tab === "want" ? (
        saved.items && <SavedList items={saved.items} onRemove={saved.remove} />
      ) : tab === "lists" ? (
        <ListsView lists={lists ?? []} me={me} />
      ) : (
        <RankView rankings={rankings} categories={categories} />
      )}
    </div>
  );
}

function EmptyCard() {
  return (
    <Card className="p-6 text-center">
      <p className="text-muted">這裡還沒有地方。</p>
      <Link href="/map" className="mt-3 inline-flex min-h-11 items-center font-bold">
        在地圖上記錄 →
      </Link>
    </Card>
  );
}

/** 去過: everything you've ranked, newest visit first. */
function WentList({ rankings, categories }: { rankings: Ranking[]; categories: Category[] }) {
  const catOf = (subId: number) => categories.find((c) => c.subcategories.some((s) => s.id === subId));
  const subName = (subId: number) => catOf(subId)?.subcategories.find((s) => s.id === subId)?.name ?? "";
  const sorted = [...rankings].sort((a, b) => (b.last_visited ?? "").localeCompare(a.last_visited ?? ""));
  if (sorted.length === 0) return <EmptyCard />;

  return (
    <Card className="px-5">
      <ul>
        {sorted.map((r) => {
          const noLocation = r.place.lat === null;
          return (
            <li key={r.id} className="border-b border-divider last:border-0">
              <Link
                href={noLocation ? `/map?place=${r.place_id}&locate=1` : `/map?place=${r.place_id}`}
                className="flex items-center gap-4 py-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[17px] font-bold">{r.place.name}</p>
                  <p className="truncate text-xs text-muted">
                    {[r.last_visited?.replaceAll("-", "/"), r.place.area, subName(r.subcategory_id)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {noLocation && <p className="mt-1 text-xs font-bold text-accent">還沒有位置 · 設定</p>}
                </div>
                <TierBadge tier={r.tier} size={44} />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** 排名: category tabs → 細項 chips → ranked list. */
function RankView({ rankings, categories }: { rankings: Ranking[]; categories: Category[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [sharing, setSharing] = useState(false);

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

  // Category view: all 細項 mixed, by hidden score (S first). 細項 view: in your ranked order.
  const rows = useMemo(() => {
    const inCat = rankings.filter((l) => subToCat.get(l.subcategory_id) === catId);
    if (subId) {
      const inSub = inCat.filter((l) => l.subcategory_id === subId);
      return inSub.sort(compareRank).map((l) => ({ log: l, rank: overallRank(l, inSub) }));
    }
    const sorted = inCat.sort((a, b) => b.score - a.score);
    return sorted.map((l) => ({ log: l, rank: 1 + sorted.filter((o) => o.score > l.score).length }));
  }, [rankings, subToCat, catId, subId]);

  function select(cat: number, sub: number | null) {
    router.replace(`/pocket?tab=rank&cat=${cat}${sub ? `&sub=${sub}` : ""}`, { scroll: false });
  }

  return (
    <>
      <div className="mb-3 flex justify-end">
        <button
          onClick={() => setSharing(true)}
          disabled={!category || rows.length === 0}
          className="min-h-11 text-sm font-bold disabled:text-muted-2"
        >
          分享清單
        </button>
      </div>

      {sharing && category && (
        <ShareListSheet
          categoryId={category.id}
          subId={subId}
          title={subId ? subName(subId) : category.name}
          friendsCount={rows.filter((r) => r.log.visibility === "friends").length}
          privateCount={rows.filter((r) => r.log.visibility !== "friends").length}
          onClose={() => setSharing(false)}
        />
      )}

      {/* Category tabs */}
      <div className="mb-4 flex rounded-full bg-surface p-1 shadow-[0_6px_20px_rgba(30,36,51,0.07)]">
        {categories.map((c) => {
          const count = rankings.filter((l) => subToCat.get(l.subcategory_id) === c.id).length;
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

      {/* 細項 chips */}
      {category && (
        <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
          <Chip selected={!subId} onClick={() => select(category.id, null)}>
            全部
          </Chip>
          {/* Only 細項 you've ranked something in (there are dozens in total). */}
          {category.subcategories
            .filter((s) => s.id === subId || rankings.some((r) => r.subcategory_id === s.id))
            .map((s) => (
              <Chip key={s.id} selected={s.id === subId} onClick={() => select(category.id, s.id)}>
                <span className="whitespace-nowrap">{s.name}</span>
              </Chip>
            ))}
        </div>
      )}

      {category && rows.length > 0 ? (
        <Card className="px-5">
          <ol>
            {rows.map(({ log, rank }) => (
              <li key={log.id} className="border-b border-divider last:border-0">
                <Link href={`/map?place=${log.place_id}`} className="flex items-center gap-4 py-4">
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
                  <TierBadge tier={log.tier} size={44} />
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <EmptyCard />
      )}
    </>
  );
}

/** 清單: your lists, lists you co-edit, and friends' lists. */
// FR-20: starting points for lists around real Taiwan situations. Tapping one only fills the box.
const LIST_IDEAS = [
  "下雨天躲雨咖啡廳",
  "月底省錢清單",
  "帶外地朋友不踩雷",
  "約會口袋名單",
  "深夜還開的店",
  "一個人也自在",
  "週末早午餐",
];

function ListsView({ lists, me }: { lists: ListSummary[]; me: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      const id = await createList(createClient(), title);
      router.push(`/lists/${id}`);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const mine = lists.filter((l) => l.owner_id === me || l.editor_ids.includes(me));
  const ideas = LIST_IDEAS.filter((idea) => !mine.some((l) => l.title.trim() === idea));
  const friends = lists.filter((l) => l.owner_id !== me && !l.editor_ids.includes(me));

  const Row = ({ l }: { l: ListSummary }) => (
    <li className="border-b border-divider last:border-0">
      <Link href={`/lists/${l.id}`} className="flex min-h-16 items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="truncate font-serif text-[17px] font-bold">{l.title}</p>
          <p className="text-xs text-muted">
            {l.item_count} 個地方
            {l.owner_id !== me && l.editor_ids.includes(me) && " · 共同編輯"}
            {l.visibility === "friends" && l.owner_id === me && " · 朋友看得到"}
            {l.share_id && " · 已分享連結"}
          </p>
        </div>
        <span className="text-muted">→</span>
      </Link>
    </li>
  );

  return (
    <>
      <form onSubmit={create} className="mb-4">
        <Card className="flex items-center gap-2 p-2 pl-5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={40}
            placeholder="例如 台南兩天一夜"
            aria-label="新清單名稱"
            className="min-h-11 min-w-0 flex-1 bg-transparent outline-none"
          />
          <button
            type="submit"
            disabled={!title.trim() || busy}
            className="min-h-11 shrink-0 rounded-full bg-ink px-5 text-sm font-bold text-white disabled:opacity-40"
          >
            ＋ 建立新清單
          </button>
        </Card>
        {ideas.length > 0 && (
          <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">
            {ideas.map((idea) => (
              <Chip key={idea} selected={title === idea} onClick={() => setTitle(idea)}>
                {idea}
              </Chip>
            ))}
          </div>
        )}
        {failed && <p className="mt-2 px-2 text-sm text-red-700">沒有建立成功,請再試一次。</p>}
      </form>

      {mine.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">還沒有清單。建立一個,把想一起去的地方收在一起。</Card>
      ) : (
        <Card className="px-5">
          <ul>{mine.map((l) => <Row key={l.id} l={l} />)}</ul>
        </Card>
      )}

      {friends.length > 0 && (
        <>
          <p className="section-label mb-3 mt-6">朋友的清單</p>
          <Card className="px-5">
            <ul>{friends.map((l) => <Row key={l.id} l={l} />)}</ul>
          </Card>
        </>
      )}
    </>
  );
}
