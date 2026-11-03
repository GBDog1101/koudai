"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { Card, ScoreRing } from "@/components/ui";
import { loadCategories } from "@/lib/data";
import { buildLookup, type Lookup } from "@/lib/mapData";
import { loadFriendGraph, loadProfiles, timeAgo, type Profile } from "@/lib/friends";
import { loadSavedPlaceIds, setSaved } from "@/lib/saves";
import { createClient } from "@/lib/supabase/client";

/** One friend's visit, with the ranking it belongs to. */
interface FeedItem {
  id: string; // visit id
  rankingId: string;
  user_id: string;
  subcategory_id: number;
  note: string | null;
  score: number;
  created_at: string;
  place: { id: string; name: string; area: string | null; lat: number | null };
}

interface VisitRow {
  id: string;
  user_id: string;
  public_note: string | null;
  created_at: string;
  ranking: { id: string; subcategory_id: number; score: number | string };
  place: FeedItem["place"];
}

// 動態 (Feed): friends' recently logged places that they chose to share.
export default function FeedPage() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [saved, setSavedIds] = useState<Set<string>>(new Set());
  const [friendCount, setFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      const me = auth.user?.id ?? "";
      const [cats, graph, savedIds, { data }] = await Promise.all([
        loadCategories(supabase),
        loadFriendGraph(supabase, me),
        loadSavedPlaceIds(supabase),
        // The database only returns visits from mutual friends whose ranking is marked 朋友可見.
        supabase
          .from("visits")
          .select(
            "id, user_id, public_note, created_at, ranking:rankings!inner(id, subcategory_id, score), place:places(id, name, area, lat)",
          )
          .neq("user_id", me)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
      const rows: FeedItem[] = ((data ?? []) as unknown as VisitRow[]).map((v) => ({
        id: v.id,
        rankingId: v.ranking.id,
        user_id: v.user_id,
        subcategory_id: v.ranking.subcategory_id,
        note: v.public_note,
        score: Number(v.ranking.score),
        created_at: v.created_at,
        place: v.place,
      }));
      setLookup(buildLookup(cats));
      setFriendCount(graph.friends.length);
      setSavedIds(savedIds);
      setItems(rows);
      setPeople(await loadProfiles(supabase, [...new Set(rows.map((r) => r.user_id))]));
      setLoading(false);
    })().catch(() => setLoading(false));
  }, []);

  async function toggleSave(placeId: string) {
    const next = !saved.has(placeId);
    const copy = new Set(saved);
    if (next) copy.add(placeId);
    else copy.delete(placeId);
    setSavedIds(copy); // update the button right away
    try {
      await setSaved(createClient(), placeId, next);
    } catch {
      setSavedIds(saved); // undo if it failed
    }
  }

  return (
    <div>
      <header className="mb-6 flex items-start justify-between gap-2">
        <div>
          <h1 className="font-serif text-3xl font-bold">口袋</h1>
          <p className="mt-1 text-sm text-muted">不看陌生人的星星,看朋友的排名</p>
        </div>
        <nav className="flex shrink-0">
          <Link href="/friends" className="flex min-h-11 items-center px-2 text-sm font-medium text-muted">
            朋友
          </Link>
          <Link href="/profile" className="flex min-h-11 items-center px-2 text-sm font-medium text-muted">
            我的檔案
          </Link>
        </nav>
      </header>

      {loading ? (
        <p className="text-muted">載入中…</p>
      ) : items.length === 0 ? (
        <Card className="p-6 text-center">
          {friendCount === 0 ? (
            <>
              <p className="font-serif text-lg font-bold">邀請朋友一起用口袋</p>
              <p className="mt-2 text-sm text-muted">互相追蹤之後,朋友分享的地方會出現在這裡。</p>
              <Link
                href="/friends"
                className="mt-5 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-[15px] font-bold text-white"
              >
                找朋友
              </Link>
            </>
          ) : (
            <>
              <p className="font-serif text-lg font-bold">朋友還沒分享地方</p>
              <p className="mt-2 text-sm text-muted">
                記錄時打開「朋友可以看到」,地方就會出現在朋友的動態裡。
              </p>
            </>
          )}
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item) => {
            const person = people.get(item.user_id);
            const cat = lookup?.categoryOfSub.get(item.subcategory_id);
            const sub = lookup?.sub.get(item.subcategory_id);
            if (!cat || !sub) return null;
            const isSaved = saved.has(item.place.id);
            return (
              <li key={item.id}>
                <Card className="p-5">
                  <div className="flex items-center gap-3">
                    <Avatar name={person?.display_name ?? "?"} size={36} />
                    <p className="min-w-0 flex-1 truncate text-sm">
                      <span className="font-bold">{person?.display_name ?? "朋友"}</span>
                      <span className="text-muted"> · {timeAgo(item.created_at)}</span>
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold" style={{ color: cat.color_text }}>
                        {[item.place.area, `${cat.name} › ${sub.name}`].filter(Boolean).join(" · ")}
                      </p>
                      <p className="mt-1 truncate font-serif text-xl font-bold">{item.place.name}</p>
                    </div>
                    <ScoreRing score={item.score} color={cat.color_ring} size={52} />
                  </div>

                  {item.note && <p className="mt-3 text-sm">「{item.note}」</p>}

                  <div className="mt-4 flex gap-2">
                    <button
                      onClick={() => toggleSave(item.place.id)}
                      aria-pressed={isSaved}
                      className={`flex min-h-11 flex-1 items-center justify-center rounded-full text-sm font-bold ${
                        isSaved ? "bg-ink text-white" : "border border-hairline bg-surface"
                      }`}
                    >
                      {isSaved ? "已存到口袋" : "存到口袋"}
                    </button>
                    {item.place.lat !== null && (
                      <Link
                        href={`/map?log=${item.rankingId}`}
                        className="flex min-h-11 flex-1 items-center justify-center rounded-full border border-hairline bg-surface text-sm font-bold"
                      >
                        在地圖上看
                      </Link>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
