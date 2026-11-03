"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import PlaceSearch from "@/components/PlaceSearch";
import { Button, Card, Chip, ScoreRing } from "@/components/ui";
import {
  FEELING_LABELS,
  RANKING_COLUMNS,
  loadCategories,
  newId,
  normalizeRanking,
  type Category,
  type Ranking,
} from "@/lib/data";
import { ensurePlace, type PlaceCandidate } from "@/lib/places";
import {
  FEELINGS,
  answer,
  overallRank,
  currentComparison,
  placeNewItem,
  progress,
  recompute,
  startSession,
  type Choice,
  type Feeling,
  type RankUpdate,
  type Session,
} from "@/lib/ranking";
import { createClient } from "@/lib/supabase/client";

type Step = "form" | "compare" | "done";
type Visibility = "private" | "friends";
const VISIBILITY_KEY = "koudai_visibility";

export default function LogPage() {
  return (
    <Suspense>
      <LogFlow />
    </Suspense>
  );
}

function LogFlow() {
  const placeParam = useSearchParams().get("place");
  const [categories, setCategories] = useState<Category[]>([]);
  const [step, setStep] = useState<Step>("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [userId, setUserId] = useState("");

  // Form
  const [place, setPlace] = useState<PlaceCandidate | null>(null);
  const [existingLog, setExistingLog] = useState<Ranking | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [subId, setSubId] = useState<number | null>(null);
  const [feeling, setFeeling] = useState<Feeling | null>(null);
  const [note, setNote] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");

  // Compare
  const [placeId, setPlaceId] = useState("");
  const [others, setOthers] = useState<Ranking[]>([]);
  const [session, setSession] = useState<Session | null>(null);

  // Done
  const [result, setResult] = useState<RankUpdate | null>(null);
  const [resultRank, setResultRank] = useState(0);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setUserId(data.user?.id ?? ""));
    loadCategories(createClient())
      .then(setCategories)
      .catch(() => setError("讀不到類別。資料庫設定好了嗎?(見 SETUP.md)"));
    try {
      if (localStorage.getItem(VISIBILITY_KEY) === "friends") setVisibility("friends");
    } catch {
      // storage unavailable — keep the default
    }
  }, []);

  // Opened as /log?place=<id> (e.g. from 存到口袋): start with that place filled in.
  useEffect(() => {
    if (!placeParam || !userId || categories.length === 0) return;
    createClient()
      .from("places")
      .select("id, name, lat, lng, address, area, city, source, source_id")
      .eq("id", placeParam)
      .maybeSingle()
      .then(({ data }) => {
        if (data) pickPlace(data as PlaceCandidate);
      });
    // pickPlace only needs userId + categories, which are in the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeParam, userId, categories]);

  const category = categories.find((c) => c.id === categoryId) ?? null;
  const sub = category?.subcategories.find((s) => s.id === subId) ?? null;

  async function pickPlace(p: PlaceCandidate) {
    setPlace(p);
    setExistingLog(null);
    if (!p.id) return;
    // Already logged this place? Pre-fill so the user re-ranks it.
    const { data } = await createClient()
      .from("rankings")
      .select(RANKING_COLUMNS)
      .eq("user_id", userId)
      .eq("place_id", p.id)
      .maybeSingle();
    if (data) {
      const log = normalizeRanking(data);
      setExistingLog(log);
      const cat = categories.find((c) => c.subcategories.some((s) => s.id === log.subcategory_id));
      setCategoryId(cat?.id ?? null);
      setSubId(log.subcategory_id);
      setFeeling(log.feeling);
      setNote(""); // the note belongs to this new visit
      setVisibility(log.visibility);
    }
  }

  function reset() {
    setStep("form");
    setPlace(null);
    setExistingLog(null);
    setFeeling(null);
    setNote("");
    setSession(null);
    setResult(null);
    setError("");
  }

  async function goCompare() {
    if (!place || !subId || !feeling) return;
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const id = await ensurePlace(supabase, place);
      setPlaceId(id);
      const { data, error } = await supabase
        .from("rankings")
        .select(RANKING_COLUMNS)
        .eq("user_id", userId)
        .eq("subcategory_id", subId);
      if (error) throw error;
      // Leave out this place's own old log (when re-ranking).
      const list = (data ?? []).map(normalizeRanking).filter((l) => l.place_id !== id);
      setOthers(list);
      const s = startSession(list, feeling);
      if (s.placement) await save(s, id, list);
      else {
        setSession(s);
        setStep("compare");
      }
    } catch (e) {
      setError("出了點問題:" + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function choose(choice: Choice) {
    if (!session) return;
    const next = answer(session, choice);
    setSession(next);
    if (next.placement) {
      setBusy(true);
      try {
        await save(next, placeId, others);
      } catch (e) {
        setError("儲存失敗:" + (e as Error).message);
      } finally {
        setBusy(false);
      }
    }
  }

  async function save(s: Session, pid: string, list: Ranking[]) {
    const supabase = createClient();
    const logId = existingLog?.id ?? newId();
    const subRanks = placeNewItem(list, logId, s.feeling, s.placement!);
    let ranks = subRanks;

    // Moved to a different subcategory? Close the gap in the old one.
    if (existingLog && existingLog.subcategory_id !== subId) {
      const { data } = await supabase
        .from("rankings")
        .select(RANKING_COLUMNS)
        .eq("user_id", userId)
        .eq("subcategory_id", existingLog.subcategory_id);
      const oldList = (data ?? []).map(normalizeRanking).filter((l) => l.id !== logId);
      ranks = ranks.concat(recompute(oldList));
    }

    // Saves the ranking, every changed position/score, and this visit — all in one step.
    const { error } = await supabase.rpc("save_ranking", {
      p_ranking: {
        id: logId,
        place_id: pid,
        subcategory_id: subId,
        feeling: s.feeling,
        visibility,
      },
      p_ranks: ranks.map(({ id, rank_position, score }) => ({ id, rank_position, score })),
      p_visit: { public_note: note.trim() },
    });
    if (error) throw error;
    // Been there now, so it no longer belongs on the 想去 list.
    await supabase.from("want_to_go").delete().eq("place_id", pid);
    try {
      localStorage.setItem(VISIBILITY_KEY, visibility);
    } catch {
      // ignore
    }
    const mine = subRanks.find((r) => r.id === logId)!;
    setResult(mine);
    setResultRank(overallRank(mine, subRanks));
    setStep("done");
  }

  // ───────── 比較 (Compare) ─────────
  if (step === "compare" && session && place && sub && category) {
    const cmp = currentComparison(session);
    const other = others.find((o) => o.id === cmp?.itemId);
    const { current, total } = progress(session);
    return (
      <div className="pt-4">
        <p className="section-label text-center">
          {sub.name} · {current} / {total}
        </p>
        <h1 className="mt-4 text-center font-serif text-2xl font-bold">你比較喜歡哪一個?</h1>

        <div className="mt-8 flex flex-col gap-3">
          <button
            disabled={busy}
            onClick={() => choose("new")}
            className="rounded-[22px] border-2 border-ink bg-surface p-5 text-left shadow-[0_6px_20px_rgba(30,36,51,0.07)]"
          >
            <span className="text-xs font-bold" style={{ color: category.color_text }}>
              新的
            </span>
            <p className="mt-1 font-serif text-xl font-bold">{place.name}</p>
            <p className="text-sm text-muted">{place.area ?? ""}</p>
          </button>

          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-divider" />還是<span className="h-px flex-1 bg-divider" />
          </div>

          {other && (
            <button
              disabled={busy}
              onClick={() => choose("existing")}
              className="flex items-center justify-between gap-3 rounded-[22px] bg-surface p-5 text-left shadow-[0_6px_20px_rgba(30,36,51,0.07)]"
            >
              <div>
                <p className="font-serif text-xl font-bold">{other.place.name}</p>
                <p className="text-sm text-muted">{other.place.area ?? ""}</p>
              </div>
              <ScoreRing score={other.score} color={category.color_ring} />
            </button>
          )}
        </div>

        <button
          disabled={busy}
          onClick={() => choose("skip")}
          className="mx-auto mt-6 block min-h-11 text-sm font-medium text-muted underline"
        >
          很難比,跳過
        </button>
        {error && <p className="mt-3 text-center text-sm text-accent">{error}</p>}
      </div>
    );
  }

  // ───────── 完成 (Done) ─────────
  if (step === "done" && result && place && sub && category) {
    return (
      <div className="flex flex-col items-center pt-12 text-center">
        <ScoreRing score={result.score} color={category.color_ring} size={120} />
        <h1 className="mt-6 font-serif text-2xl font-bold">{place.name} 已收進口袋</h1>
        <p className="mt-2 text-muted">
          在你的「{sub.name}」裡排第 {resultRank} 名
        </p>
        <div className="mt-8 flex w-full flex-col gap-3">
          <Link
            href={`/rankings?cat=${category.id}&sub=${sub.id}`}
            className="flex min-h-12 items-center justify-center rounded-full bg-ink font-bold text-white"
          >
            看我的排名
          </Link>
          <Link
            href={`/map?place=${placeId}`}
            className="flex min-h-12 items-center justify-center rounded-full border border-hairline bg-surface font-bold"
          >
            在地圖上看
          </Link>
          <button onClick={reset} className="min-h-11 text-sm font-medium text-muted">
            再記一個
          </button>
        </div>
      </div>
    );
  }

  // ───────── 記錄 (Log form) ─────────
  return (
    <div>
      <h1 className="mb-6 font-serif text-2xl font-bold">記錄</h1>

      <section className="mb-6">
        <p className="section-label mb-3">地點</p>
        {place ? (
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-serif text-xl font-bold">{place.name}</p>
                <p className="text-sm text-muted">{place.address ?? place.area ?? ""}</p>
              </div>
              <button onClick={() => setPlace(null)} className="min-h-11 text-sm text-muted">
                換一個
              </button>
            </div>
            {!place.id && (
              <input
                value={place.area ?? ""}
                onChange={(e) => setPlace({ ...place, area: e.target.value })}
                placeholder="區域(例如 公館)"
                maxLength={20}
                className="mt-3 min-h-11 w-full rounded-full border border-hairline px-4 text-sm outline-none focus:border-ink"
              />
            )}
            {existingLog && (
              <p className="mt-3 text-sm text-accent">你已經記錄過這裡,這次會重新排名。</p>
            )}
          </Card>
        ) : (
          <PlaceSearch onPick={pickPlace} />
        )}
      </section>

      <section className="mb-6">
        <p className="section-label mb-3">類別</p>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <Chip
              key={c.id}
              selected={c.id === categoryId}
              dotColor={c.color_ring}
              onClick={() => {
                setCategoryId(c.id);
                setSubId(null);
              }}
            >
              {c.name}
            </Chip>
          ))}
        </div>
      </section>

      {category && (
        <section className="mb-6">
          <p className="section-label mb-3">細項</p>
          <div className="flex flex-wrap gap-2">
            {category.subcategories.map((s) => (
              <Chip key={s.id} selected={s.id === subId} onClick={() => setSubId(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        </section>
      )}

      <section className="mb-6">
        <p className="section-label mb-3">整體感覺</p>
        <div className="flex gap-2">
          {FEELINGS.map((f) => (
            <Chip key={f} selected={f === feeling} onClick={() => setFeeling(f)}>
              {FEELING_LABELS[f]}
            </Chip>
          ))}
        </div>
      </section>

      <section className="mb-6">
        <p className="section-label mb-3">一句話(選填)</p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={140}
          placeholder="湯頭很濃,排隊值得"
          className="min-h-12 w-full rounded-full border border-hairline bg-surface px-5 outline-none focus:border-ink"
        />
      </section>

      <section className="mb-8">
        <button
          type="button"
          role="switch"
          aria-checked={visibility === "friends"}
          onClick={() => setVisibility(visibility === "friends" ? "private" : "friends")}
          className="flex min-h-12 w-full items-center justify-between gap-4 text-left"
        >
          <span>
            <span className="block font-medium">朋友可以看到</span>
            <span className="block text-xs text-muted">
              {visibility === "friends" ? "互相追蹤的朋友會在動態看到這個地方" : "只有你自己看得到"}
            </span>
          </span>
          <span
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              visibility === "friends" ? "bg-ink" : "bg-hairline"
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                visibility === "friends" ? "left-6" : "left-1"
              }`}
            />
          </span>
        </button>
      </section>

      <Button
        className="w-full"
        disabled={!place || !place.name || !subId || !feeling || busy}
        onClick={goCompare}
      >
        {busy ? "處理中…" : "下一步:比較排名"}
      </Button>
      {error && <p className="mt-3 text-sm text-accent">{error}</p>}
    </div>
  );
}
