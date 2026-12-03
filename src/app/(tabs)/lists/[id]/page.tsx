"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Sheet from "@/components/Sheet";
import { useTierPack } from "@/components/TierBadge";
import { Button, Card, Chip } from "@/components/ui";
import { RANKING_COLUMNS, normalizeRanking, type Ranking } from "@/lib/data";
import { loadFriendGraph, loadProfiles, type Profile } from "@/lib/friends";
import {
  addListItem,
  deleteList,
  loadList,
  newShareId,
  removeListItem,
  reorderList,
  setEditor,
  updateList,
  type ListDetail,
} from "@/lib/lists";
import { searchPlaces } from "@/lib/map";
import { saveTarget, targetFromSearch, type PlaceTarget } from "@/lib/placeTarget";
import { lineShareUrl } from "@/lib/social";
import { createClient } from "@/lib/supabase/client";
import { TIER_PACKS } from "@/lib/tiers";

export default function ListPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState("");
  const [list, setList] = useState<ListDetail | null | undefined>(undefined);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [friends, setFriends] = useState<Profile[]>([]);
  const [myRankings, setMyRankings] = useState<Ranking[]>([]);
  const [adding, setAdding] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState("");
  const [copied, setCopied] = useState(false);
  const labels = TIER_PACKS[useTierPack()].labels;

  const reload = useCallback(async () => {
    const supabase = createClient();
    const l = await loadList(supabase, id);
    setList(l);
    if (l) {
      setTitle(l.title);
      setPeople(await loadProfiles(supabase, [l.owner_id, ...l.editor_ids]));
    }
  }, [id]);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      const myId = data.user?.id ?? "";
      setMe(myId);
      const [graph, mine] = await Promise.all([
        loadFriendGraph(supabase, myId),
        supabase.from("rankings").select(RANKING_COLUMNS).eq("user_id", myId),
      ]);
      setFriends(graph.friends);
      setMyRankings((mine.data ?? []).map(normalizeRanking));
      await reload();
    })().catch(() => setList(null));
  }, [reload]);

  if (list === undefined) return <p className="text-muted">載入中…</p>;
  if (list === null) {
    return (
      <Card className="mt-10 p-6 text-center">
        <p className="font-serif text-lg font-bold">找不到這份清單</p>
        <Link href="/pocket?tab=lists" className="mt-3 inline-block font-bold">回到清單 →</Link>
      </Card>
    );
  }

  const isOwner = list.owner_id === me;
  const canEdit = isOwner || list.editor_ids.includes(me);
  const tierFor = (placeId: string) => myRankings.find((r) => r.place_id === placeId)?.tier ?? null;
  const shareUrl = list.share_id && typeof window !== "undefined" ? `${window.location.origin}/l/${list.share_id}` : "";

  async function move(i: number, dir: -1 | 1) {
    if (!list) return;
    const items = [...list.items];
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    setList({ ...list, items: items.map((it, k) => ({ ...it, sort_order: k })) });
    await reorderList(createClient(), list.id, items);
  }

  async function remove(placeId: string) {
    if (!list) return;
    setList({ ...list, items: list.items.filter((x) => x.place_id !== placeId) });
    await removeListItem(createClient(), list.id, placeId);
  }

  async function saveTitle() {
    if (!list || !title.trim()) return;
    await updateList(createClient(), list.id, { title: title.trim() });
    setEditingTitle(false);
    reload();
  }

  async function share() {
    if (!list) return;
    let sid = list.share_id;
    if (!sid) {
      sid = newShareId();
      await updateList(createClient(), list.id, { share_id: sid });
      await reload();
    }
    const url = `${window.location.origin}/l/${sid}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: list.title, url });
        return;
      } catch {
        // cancelled — fall back to copy
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function stopSharing() {
    if (!list || !confirm("停止分享?拿到連結的人就打不開了。")) return;
    await updateList(createClient(), list.id, { share_id: null });
    reload();
  }

  async function removeList() {
    if (!list || !confirm(`刪除「${list.title}」?`)) return;
    await deleteList(createClient(), list.id);
    router.replace("/pocket?tab=lists");
  }

  return (
    <div>
      <Link href="/pocket?tab=lists" className="mb-2 inline-flex min-h-11 items-center text-sm text-muted">
        ← 清單
      </Link>

      {editingTitle ? (
        <div className="flex gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={40}
            autoFocus
            aria-label="清單名稱"
            className="min-h-12 min-w-0 flex-1 rounded-full border border-hairline px-5 font-serif text-lg outline-none focus:border-ink"
          />
          <Button onClick={saveTitle}>儲存</Button>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-2">
          <h1 className="font-serif text-2xl font-bold">{list.title}</h1>
          {isOwner && (
            <button onClick={() => setEditingTitle(true)} className="min-h-11 shrink-0 px-2 text-sm text-muted">
              改名
            </button>
          )}
        </div>
      )}
      <p className="mt-1 text-sm text-muted">
        {people.get(list.owner_id)?.display_name ?? ""} 的清單 · {list.items.length} 個地方
        {list.editor_ids.length > 0 &&
          ` · 共同編輯:${list.editor_ids.map((e) => people.get(e)?.display_name ?? "朋友").join("、")}`}
      </p>

      {/* Places */}
      <Card className="mt-5 px-5">
        {list.items.length === 0 && <p className="py-5 text-center text-sm text-muted">還沒有地方。</p>}
        <ol>
          {list.items.map((it, i) => {
            const tier = tierFor(it.place_id);
            return (
              <li key={it.place_id} className="flex items-center gap-2 border-b border-divider py-3 last:border-0">
                <span className="w-5 text-center font-serif font-bold text-muted">{i + 1}</span>
                <Link href={`/map?place=${it.place_id}`} className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[17px] font-bold">{it.place.name}</p>
                  <p className="text-xs text-muted">
                    {[it.place.area, tier ? `我的 ${labels[tier]}` : null].filter(Boolean).join(" · ")}
                  </p>
                </Link>
                {canEdit && (
                  <div className="flex shrink-0 items-center">
                    <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="往上" className="h-11 w-8 text-muted disabled:opacity-30">↑</button>
                    <button onClick={() => move(i, 1)} disabled={i === list.items.length - 1} aria-label="往下" className="h-11 w-8 text-muted disabled:opacity-30">↓</button>
                    <button onClick={() => remove(it.place_id)} aria-label={`移除 ${it.place.name}`} className="h-11 w-8 text-muted">✕</button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </Card>
      {canEdit && (
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setAdding(true)}>
          ＋ 加地點
        </Button>
      )}

      {/* Owner settings */}
      {isOwner && (
        <>
          <p className="section-label mb-3 mt-8">誰看得到</p>
          <div className="flex gap-2">
            <Chip selected={list.visibility === "private"} onClick={async () => { await updateList(createClient(), list.id, { visibility: "private" }); reload(); }}>
              只有我(和共同編輯)
            </Chip>
            <Chip selected={list.visibility === "friends"} onClick={async () => { await updateList(createClient(), list.id, { visibility: "friends" }); reload(); }}>
              朋友
            </Chip>
          </div>

          {friends.length > 0 && (
            <>
              <p className="section-label mb-3 mt-6">共同編輯</p>
              <div className="flex flex-wrap gap-2">
                {friends.map((f) => {
                  const on = list.editor_ids.includes(f.id);
                  return (
                    <Chip key={f.id} selected={on} onClick={async () => { await setEditor(createClient(), list.id, f.id, !on); reload(); }}>
                      {f.display_name}
                    </Chip>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted">共同編輯可以加地點、排順序。</p>
            </>
          )}

          <p className="section-label mb-3 mt-6">分享</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={share}>{copied ? "已複製連結" : list.share_id ? "分享連結" : "建立分享連結"}</Button>
            {list.share_id && (
              <>
                <a
                  href={lineShareUrl(`口袋清單「${list.title}」`, shareUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 items-center rounded-full bg-[#06C755] px-6 text-[15px] font-bold text-white"
                >
                  分享到 LINE
                </a>
                <Button variant="secondary" onClick={stopSharing}>停止分享</Button>
              </>
            )}
          </div>
          {list.share_id && <p className="mt-2 text-xs text-muted">拿到連結的人不需要帳號就能看(只能看,不能改)。</p>}

          <button onClick={removeList} className="mt-10 min-h-11 text-sm text-accent">
            刪除這份清單
          </button>
        </>
      )}
      {!isOwner && list.editor_ids.includes(me) && (
        <button
          onClick={async () => { await setEditor(createClient(), list.id, me, false); router.replace("/pocket?tab=lists"); }}
          className="mt-8 min-h-11 text-sm text-muted"
        >
          不再共同編輯
        </button>
      )}

      {adding && (
        <AddPlaceSheet
          myRankings={myRankings}
          existing={new Set(list.items.map((i) => i.place_id))}
          onClose={() => setAdding(false)}
          onAdd={async (t) => {
            const supabase = createClient();
            const placeId = await saveTarget(supabase, t);
            await addListItem(supabase, list.id, placeId, list.items.length);
            await reload();
          }}
        />
      )}
    </div>
  );
}

function AddPlaceSheet({
  myRankings,
  existing,
  onAdd,
  onClose,
}: {
  myRankings: Ranking[];
  existing: Set<string>;
  onAdd: (t: PlaceTarget) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceTarget[]>([]);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const labels = TIER_PACKS[useTierPack()].labels;

  useEffect(() => {
    const q = query.trim();
    if (!q) return setResults([]);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q, undefined, ctrl.signal).then((r) => setResults(r.map(targetFromSearch))).catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const mine = myRankings
    .filter((r) => !query.trim() || r.place.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  async function add(key: string, t: PlaceTarget) {
    setAdded((s) => new Set(s).add(key));
    await onAdd(t);
  }

  const Row = ({ k, t, right, done }: { k: string; t: PlaceTarget; right: string; done: boolean }) => (
    <li className="flex items-center gap-3 border-b border-divider py-2 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{t.name}</p>
        {right && <p className="truncate text-xs text-muted">{right}</p>}
      </div>
      <button
        disabled={done}
        onClick={() => add(k, t)}
        className="min-h-10 shrink-0 rounded-full border border-hairline px-4 text-sm font-bold disabled:border-transparent disabled:text-muted"
      >
        {done ? "已加入" : "加入"}
      </button>
    </li>
  );

  return (
    <div className="fixed left-1/2 top-[env(safe-area-inset-top)] bottom-[calc(65px+env(safe-area-inset-bottom))] z-40 w-full max-w-[430px] -translate-x-1/2">
      <Sheet label="加地點" onClose={onClose} dim>
        <h2 className="font-serif text-xl font-bold">加地點</h2>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜尋地點"
          aria-label="搜尋地點"
          className="mt-3 min-h-12 w-full rounded-full border border-hairline px-5 outline-none focus:border-ink"
        />
        {mine.length > 0 && <p className="section-label mb-1 mt-4">你的口袋</p>}
        <ul>
          {mine.map((r) => (
            <Row
              key={r.id}
              k={r.place_id}
              t={{ id: r.place_id, name: r.place.name, lat: r.place.lat, lng: null, address: null, area: r.place.area, city: null, source: "manual", source_id: null }}
              right={[r.place.area, labels[r.tier]].filter(Boolean).join(" · ")}
              done={existing.has(r.place_id) || added.has(r.place_id)}
            />
          ))}
        </ul>
        {results.length > 0 && <p className="section-label mb-1 mt-4">搜尋結果</p>}
        <ul>
          {results.map((t, i) => (
            <Row key={t.source_id ?? i} k={t.source_id ?? String(i)} t={t} right={t.address ?? t.area ?? ""} done={added.has(t.source_id ?? String(i))} />
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
