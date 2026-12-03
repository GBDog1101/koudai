"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import QuestionCard from "@/components/feed/QuestionCard";
import VisitCard from "@/components/feed/VisitCard";
import { Button, Card, Chip } from "@/components/ui";
import { RANKING_COLUMNS, loadCategories, normalizeRanking, type Ranking } from "@/lib/data";
import { loadReference, type Label } from "@/lib/details";
import { loadFriendGraph, loadProfiles, type Profile } from "@/lib/friends";
import { buildLookup, type Lookup } from "@/lib/mapData";
import { photoUrls as loadPhotoUrls } from "@/lib/photos";
import { loadSavedPlaceIds, setSaved } from "@/lib/saves";
import {
  activitySeenAt,
  askQuestion,
  loadActivity,
  loadFeedVisits,
  loadQuestions,
  type FeedVisit,
  type Question,
} from "@/lib/social";
import { createClient } from "@/lib/supabase/client";

type Tab = "recent" | "nearby" | "hot";
const TABS: { id: Tab; label: string }[] = [
  { id: "recent", label: "朋友推薦" },
  { id: "nearby", label: "附近" },
  { id: "hot", label: "本週熱門" },
];

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// 動態 (Feed)
export default function FeedPage() {
  const [me, setMe] = useState("");
  const [visits, setVisits] = useState<FeedVisit[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [saved, setSavedIds] = useState<Set<string>>(new Set());
  const [myRankings, setMyRankings] = useState<Ranking[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<Tab>("recent");
  const [query, setQuery] = useState("");
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locError, setLocError] = useState("");
  const [asking, setAsking] = useState("");
  const [askBusy, setAskBusy] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    const myId = auth.user?.id ?? "";
    setMe(myId);
    const [cats, ref, graph, savedIds, feed, qs, mine] = await Promise.all([
      loadCategories(supabase),
      loadReference(supabase),
      loadFriendGraph(supabase, myId),
      loadSavedPlaceIds(supabase),
      loadFeedVisits(supabase, myId),
      loadQuestions(supabase),
      supabase.from("rankings").select(RANKING_COLUMNS).eq("user_id", myId),
    ]);
    setLookup(buildLookup(cats));
    setLabels(ref.labels);
    setFriendCount(graph.friends.length);
    setSavedIds(savedIds);
    setVisits(feed);
    setQuestions(qs);
    setMyRankings((mine.data ?? []).map(normalizeRanking));
    const ids = new Set<string>([
      ...graph.friends.map((f) => f.id),
      ...feed.flatMap((v) => [v.user_id, ...v.companion_ids]),
      ...qs.flatMap((q) => [q.user_id, ...q.answers.map((a) => a.user_id)]),
    ]);
    setPeople(await loadProfiles(supabase, [...ids]));
    setUrls(await loadPhotoUrls(supabase, feed.flatMap((v) => v.photo_paths)));
    setLoading(false);
    // Unread badge
    const seen = activitySeenAt();
    loadActivity(supabase, myId)
      .then((a) => setUnread(a.filter((x) => x.at > seen && !(x.kind === "tag" && x.tag.confirmed)).length))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().catch(() => setLoading(false));
  }, [load]);

  async function toggleWant(placeId: string) {
    const next = !saved.has(placeId);
    const copy = new Set(saved);
    if (next) copy.add(placeId);
    else copy.delete(placeId);
    setSavedIds(copy);
    try {
      await setSaved(createClient(), placeId, next);
    } catch {
      setSavedIds(saved);
    }
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!asking.trim()) return;
    setAskBusy(true);
    await askQuestion(createClient(), asking);
    setAsking("");
    setAskBusy(false);
    setQuestions(await loadQuestions(createClient()));
  }

  function pickTab(t: Tab) {
    setTab(t);
    if (t === "nearby" && !here) {
      if (!window.isSecureContext || !navigator.geolocation) return setLocError("需要 https 才能找附近");
      // Only used right now to sort by distance — never saved.
      navigator.geolocation.getCurrentPosition(
        (p) => setHere({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => setLocError("沒有定位權限,無法顯示附近的推薦。"),
        { timeout: 10000 },
      );
    }
  }

  const myPlaceIds = useMemo(() => new Set(myRankings.map((r) => r.place_id)), [myRankings]);

  // Search: place, friend, label, dish, or question text.
  const q = query.trim().toLowerCase();
  const matchVisit = (v: FeedVisit) =>
    !q ||
    v.place.name.toLowerCase().includes(q) ||
    (people.get(v.user_id)?.display_name ?? "").toLowerCase().includes(q) ||
    v.label_ids.some((id) => (labels.find((l) => l.id === id)?.name ?? "").includes(q)) ||
    v.dishes.some((d) => d.toLowerCase().includes(q));

  const items: (FeedVisit | Question)[] = useMemo(() => {
    const vs = visits.filter(matchVisit);
    if (tab === "nearby") {
      if (!here) return [];
      return vs
        .filter((v) => v.place.lat !== null && v.place.lng !== null)
        .map((v) => ({ v, d: km(here, { lat: v.place.lat!, lng: v.place.lng! }) }))
        .filter((x) => x.d <= 5)
        .sort((a, b) => a.d - b.d)
        .map((x) => x.v);
    }
    if (tab === "hot") {
      // Places friends went to most this week; one card per place (the newest visit).
      const since = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
      const recent = vs.filter((v) => v.created_at >= since);
      const count = new Map<string, number>();
      recent.forEach((v) => count.set(v.place.id, (count.get(v.place.id) ?? 0) + 1));
      const seen = new Set<string>();
      return recent
        .filter((v) => (seen.has(v.place.id) ? false : (seen.add(v.place.id), true)))
        .sort((a, b) => (count.get(b.place.id)! - count.get(a.place.id)!) || b.score - a.score);
    }
    const qs = questions.filter((x) => !q || x.body.toLowerCase().includes(q));
    return [...qs, ...vs].sort((a, b) => b.created_at.localeCompare(a.created_at));
    // matchVisit depends on q, people, labels
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visits, questions, tab, here, q, people, labels]);

  return (
    <div>
      <header className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h1 className="font-serif text-2xl font-bold">Pokodai 口袋</h1>
          <p className="mt-1 text-sm text-muted">不看陌生人的星星,看朋友的排名</p>
        </div>
        <nav className="flex shrink-0 items-center">
          <Link href="/friends" className="flex min-h-11 items-center px-2 text-sm font-medium text-muted">
            朋友
          </Link>
          <Link href="/notifications" aria-label={`通知${unread ? `,${unread} 則新的` : ""}`} className="relative flex h-11 w-11 items-center justify-center text-ink">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
              <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" strokeLinejoin="round" />
              <path d="M10 20.5a2 2 0 0 0 4 0" />
            </svg>
            {unread > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Link>
        </nav>
      </header>

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜尋地點、朋友、標籤"
        aria-label="搜尋地點、朋友、標籤"
        className="min-h-12 w-full rounded-full border border-hairline bg-surface px-5 outline-none focus:border-ink"
      />
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <Chip key={t.id} selected={tab === t.id} onClick={() => pickTab(t.id)}>
            {t.label}
          </Chip>
        ))}
      </div>

      {/* 問朋友 */}
      {friendCount > 0 && tab === "recent" && (
        <form onSubmit={ask} className="mt-4">
          <Card className="flex items-center gap-2 p-2 pl-5">
            <input
              value={asking}
              onChange={(e) => setAsking(e.target.value)}
              maxLength={140}
              placeholder="問朋友:今天吃什麼?"
              aria-label="問朋友"
              className="min-h-11 min-w-0 flex-1 bg-transparent outline-none"
            />
            <Button type="submit" disabled={!asking.trim() || askBusy} className="min-h-11 px-5 text-sm">
              發問
            </Button>
          </Card>
        </form>
      )}

      <div className="mt-4">
        {loading || !lookup ? (
          <p className="text-muted">載入中…</p>
        ) : friendCount === 0 ? (
          <Card className="p-6 text-center">
            <p className="font-serif text-lg font-bold">邀請朋友一起用口袋</p>
            <p className="mt-2 text-sm text-muted">互相追蹤之後,朋友分享的地方會出現在這裡。</p>
            <Link href="/friends" className="mt-5 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-[15px] font-bold text-white">
              找朋友
            </Link>
          </Card>
        ) : tab === "nearby" && !here ? (
          <Card className="p-6 text-center text-sm text-muted">{locError || "正在找你的位置…"}</Card>
        ) : items.length === 0 ? (
          <Card className="p-6 text-center">
            <p className="font-serif text-lg font-bold">
              {q ? "找不到符合的動態" : tab === "nearby" ? "附近 5 公里內還沒有朋友的推薦" : tab === "hot" ? "這週朋友還沒去新地方" : "朋友還沒分享地方"}
            </p>
            {!q && tab === "recent" && (
              <p className="mt-2 text-sm text-muted">記錄時打開「朋友可以看到」,地方就會出現在朋友的動態裡。</p>
            )}
          </Card>
        ) : (
          <ul className="flex flex-col gap-4">
            {items.map((item) => (
              <li key={`${item.kind}-${item.id}`}>
                {item.kind === "question" ? (
                  <QuestionCard
                    q={item}
                    me={me}
                    people={people}
                    myRankings={myRankings}
                    onChanged={async () => setQuestions(await loadQuestions(createClient()))}
                  />
                ) : (
                  <VisitCard
                    v={item}
                    me={me}
                    people={people}
                    lookup={lookup}
                    labels={labels}
                    photoUrls={urls}
                    isWant={saved.has(item.place.id)}
                    iRanked={myPlaceIds.has(item.place.id)}
                    onToggleWant={() => toggleWant(item.place.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
