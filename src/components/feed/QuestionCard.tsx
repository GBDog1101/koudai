"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { ReportSheet } from "@/components/ReportSheet";
import Sheet from "@/components/Sheet";
import { useTierPack } from "@/components/TierBadge";
import { Button, Card } from "@/components/ui";
import type { Ranking } from "@/lib/data";
import { timeAgo, type Profile } from "@/lib/friends";
import { searchPlaces } from "@/lib/map";
import { saveTarget, targetFromSearch, type PlaceTarget } from "@/lib/placeTarget";
import { answerQuestion, deleteQuestion, type Question } from "@/lib/social";
import { createClient } from "@/lib/supabase/client";
import { TIER_PACKS } from "@/lib/tiers";

// 「問朋友:今天吃什麼?」 post + friends' answers (each answer is a place).
export default function QuestionCard({
  q,
  me,
  people,
  myRankings,
  onChanged,
}: {
  q: Question;
  me: string;
  people: Map<string, Profile>;
  myRankings: Ranking[];
  onChanged: () => void;
}) {
  const [answering, setAnswering] = useState(false);
  const name = (id: string) => (id === me ? "你" : people.get(id)?.display_name ?? "朋友");
  const mine = q.user_id === me;
  // L4 檢舉: the question, or someone's answer.
  const [reporting, setReporting] = useState<{ kind: "question" | "answer"; id: string; who: string } | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());

  async function remove() {
    if (!confirm("刪除這個問題?")) return;
    await deleteQuestion(createClient(), q.id);
    onChanged();
  }

  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <Avatar name={name(q.user_id)} size={36} />
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-bold">{name(q.user_id)}</span>
          <span className="text-muted"> 問朋友 · {timeAgo(q.created_at)}</span>
        </p>
        {mine ? (
          <button onClick={remove} className="min-h-11 px-2 text-xs text-muted">
            刪除
          </button>
        ) : (
          <button
            onClick={() => setReporting({ kind: "question", id: q.id, who: name(q.user_id) })}
            disabled={reported.has(q.id)}
            aria-label="檢舉這個問題"
            className="min-h-11 px-2 text-lg leading-none text-muted"
          >
            {reported.has(q.id) ? <span className="text-xs">已檢舉</span> : "⋯"}
          </button>
        )}
      </div>
      <p className="mt-3 font-serif text-xl font-bold">{q.body}</p>

      {q.answers.length > 0 && (
        <ol className="mt-3 flex flex-col gap-2">
          {q.answers.map((a) => (
            <li key={a.id} className="relative">
              {a.user_id !== me && (
                <button
                  onClick={() => setReporting({ kind: "answer", id: a.id, who: name(a.user_id) })}
                  disabled={reported.has(a.id)}
                  className="absolute right-2 top-1 z-10 min-h-9 px-2 text-xs text-muted"
                >
                  {reported.has(a.id) ? "已檢舉" : "檢舉"}
                </button>
              )}
              <Link href={`/map?place=${a.place.id}`} className="block rounded-2xl bg-bg px-4 py-3 pr-14">
                <p className="text-xs text-muted">{name(a.user_id)} 推薦</p>
                <p className="font-serif font-bold">
                  {a.place.name}
                  {a.place.area && <span className="ml-2 font-sans text-xs font-normal text-muted">{a.place.area}</span>}
                </p>
                {a.note && <p className="mt-0.5 text-sm">「{a.note}」</p>}
              </Link>
            </li>
          ))}
        </ol>
      )}

      {!mine && (
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setAnswering(true)}>
          推薦一個地方
        </Button>
      )}
      {mine && q.answers.length === 0 && <p className="mt-3 text-sm text-muted">等朋友推薦中…</p>}

      {reporting && (
        <ReportSheet
          kind={reporting.kind}
          targetId={reporting.id}
          who={reporting.who}
          onReported={() => setReported((r) => new Set(r).add(reporting.id))}
          onClose={() => setReporting(null)}
        />
      )}
      {answering && (
        <AnswerSheet
          question={q}
          myRankings={myRankings}
          onClose={() => setAnswering(false)}
          onDone={() => {
            setAnswering(false);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

function AnswerSheet({
  question,
  myRankings,
  onClose,
  onDone,
}: {
  question: Question;
  myRankings: Ranking[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceTarget[]>([]);
  const [picked, setPicked] = useState<PlaceTarget | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const labels = TIER_PACKS[useTierPack()].labels;

  // Your own best places first, then anything from search.
  const myTop = [...myRankings].sort((a, b) => b.score - a.score);
  const myMatches = (query.trim()
    ? myTop.filter((r) => r.place.name.toLowerCase().includes(query.trim().toLowerCase()))
    : myTop
  ).slice(0, 6);

  useEffect(() => {
    const q = query.trim();
    if (!q) return setResults([]);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q, undefined, ctrl.signal)
        .then((r) => setResults(r.map(targetFromSearch)))
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  async function send() {
    if (!picked) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const placeId = await saveTarget(supabase, picked);
      await answerQuestion(supabase, question.id, placeId, note);
      onDone();
    } catch (e) {
      setError("送出失敗:" + (e as Error).message);
      setBusy(false);
    }
  }

  const fromRanking = (r: Ranking): PlaceTarget => ({
    id: r.place_id,
    name: r.place.name,
    lat: r.place.lat,
    lng: null,
    address: null,
    area: r.place.area,
    city: null,
    source: "manual",
    source_id: null,
  });

  return (
    <div className="fixed left-1/2 top-[env(safe-area-inset-top)] bottom-[calc(65px+env(safe-area-inset-bottom))] z-40 w-full max-w-[430px] -translate-x-1/2">
      <Sheet label="推薦一個地方" onClose={onClose} dim>
        <p className="text-sm text-muted">回答</p>
        <h2 className="font-serif text-xl font-bold">{question.body}</h2>

        {picked ? (
          <>
            <div className="mt-4 flex items-center justify-between rounded-2xl bg-bg px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-serif font-bold">{picked.name}</p>
                {picked.area && <p className="text-xs text-muted">{picked.area}</p>}
              </div>
              <button onClick={() => setPicked(null)} className="min-h-11 px-2 text-sm text-muted">
                換一個
              </button>
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={140}
              placeholder="為什麼推薦?(選填)"
              aria-label="推薦原因"
              className="mt-3 min-h-12 w-full rounded-full border border-hairline px-5 outline-none focus:border-ink"
            />
            <Button className="mt-4 w-full" disabled={busy} onClick={send}>
              {busy ? "送出中…" : "送出推薦"}
            </Button>
            {error && <p className="mt-2 text-sm text-accent">{error}</p>}
          </>
        ) : (
          <>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋地點"
              aria-label="搜尋地點"
              className="mt-4 min-h-12 w-full rounded-full border border-hairline px-5 outline-none focus:border-ink"
            />
            {myMatches.length > 0 && <p className="section-label mb-1 mt-4">你的口袋</p>}
            <ul>
              {myMatches.map((r) => (
                <li key={r.id} className="border-b border-divider last:border-0">
                  <button onClick={() => setPicked(fromRanking(r))} className="flex min-h-12 w-full items-center justify-between gap-3 text-left">
                    <span className="truncate font-medium">{r.place.name}</span>
                    <span className="shrink-0 text-xs text-muted">{labels[r.tier]}</span>
                  </button>
                </li>
              ))}
            </ul>
            {results.length > 0 && <p className="section-label mb-1 mt-4">搜尋結果</p>}
            <ul>
              {results.map((t, i) => (
                <li key={t.source_id ?? i} className="border-b border-divider last:border-0">
                  <button onClick={() => setPicked(t)} className="flex min-h-12 w-full flex-col items-start justify-center py-2 text-left">
                    <span className="font-medium">{t.name}</span>
                    {(t.address || t.area) && <span className="text-xs text-muted">{t.address ?? t.area}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Sheet>
    </div>
  );
}
