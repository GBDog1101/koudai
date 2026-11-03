"use client";

import { useEffect, useMemo, useState } from "react";
import Sheet from "@/components/Sheet";
import { Button, Chip, ScoreRing } from "@/components/ui";
import { FEELING_LABELS, newId, type Category } from "@/lib/data";
import type { MapLog } from "@/lib/mapData";
import { guessSubcategory, saveTarget, type PlaceTarget } from "@/lib/placeTarget";
import {
  FEELINGS,
  answer,
  currentComparison,
  overallRank,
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

type Visibility = "private" | "friends";
const VISIBILITY_KEY = "koudai_visibility";

/**
 * 記錄 → 比較 → 完成, as sheets over the map.
 * `existing` = re-ranking a place you already ranked (「重新排名」): no new visit is added.
 */
export default function LogSheets({
  target,
  categories,
  myRankings,
  existing,
  onSaved,
  onClose,
}: {
  target: PlaceTarget;
  categories: Category[];
  myRankings: MapLog[];
  existing: MapLog | null;
  /** Called right after saving, so the map can show the new badge behind the sheet. */
  onSaved: (placeId: string) => void;
  /** Called when the user leaves the done sheet (or cancels). */
  onClose: (placeId: string | null) => void;
}) {
  const [step, setStep] = useState<"form" | "compare" | "done">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Form, pre-filled from the place (or from the existing ranking when re-ranking)
  const startCategory = useMemo(() => {
    if (existing) return categories.find((c) => c.subcategories.some((s) => s.id === existing.subcategory_id));
    return categories.find((c) => c.name === target.categoryName);
  }, [categories, existing, target.categoryName]);
  const [categoryId, setCategoryId] = useState<number | null>(startCategory?.id ?? null);
  const [subId, setSubId] = useState<number | null>(
    existing?.subcategory_id ?? (startCategory ? guessSubcategory(startCategory, target) : null),
  );
  const [feeling, setFeeling] = useState<Feeling | null>(existing?.feeling ?? null);
  const [visibility, setVisibility] = useState<Visibility>(existing?.visibility ?? "private");

  // Compare
  const [placeId, setPlaceId] = useState<string | null>(target.id ?? null);
  const [others, setOthers] = useState<MapLog[]>([]);
  const [session, setSession] = useState<Session | null>(null);

  // Done
  const [result, setResult] = useState<RankUpdate | null>(null);
  const [rank, setRank] = useState(0);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (existing) return; // keep the ranking's own setting
    try {
      if (localStorage.getItem(VISIBILITY_KEY) === "friends") setVisibility("friends");
    } catch {
      // storage unavailable — keep the default
    }
  }, [existing]);

  const category = categories.find((c) => c.id === categoryId) ?? null;
  const sub = category?.subcategories.find((s) => s.id === subId) ?? null;

  // Will this need comparisons? (Only if the same 細項 + feeling already has places.)
  const needsCompare =
    !!subId &&
    !!feeling &&
    myRankings.some((r) => r.subcategory_id === subId && r.feeling === feeling && r.place.id !== placeId);

  async function next() {
    if (!subId || !feeling) return;
    setBusy(true);
    setError("");
    try {
      const pid = await saveTarget(createClient(), target);
      setPlaceId(pid);
      const list = myRankings.filter((r) => r.subcategory_id === subId && r.place.id !== pid);
      setOthers(list);
      const s = startSession(list, feeling);
      if (s.placement) await save(s, pid, list);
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
    if (!session || !placeId) return;
    const nextSession = answer(session, choice);
    setSession(nextSession);
    if (nextSession.placement) {
      setBusy(true);
      try {
        await save(nextSession, placeId, others);
      } catch (e) {
        setError("儲存失敗:" + (e as Error).message);
      } finally {
        setBusy(false);
      }
    }
  }

  async function save(s: Session, pid: string, list: MapLog[]) {
    const supabase = createClient();
    const rankingId = existing?.id ?? newId();
    const subRanks = placeNewItem(list, rankingId, s.feeling, s.placement!);
    let ranks = subRanks;

    // Moved to a different 細項? Close the gap in the old one.
    if (existing && existing.subcategory_id !== subId) {
      const oldList = myRankings.filter(
        (r) => r.subcategory_id === existing.subcategory_id && r.id !== rankingId,
      );
      ranks = ranks.concat(recompute(oldList));
    }

    // Saves the ranking, every changed position/score and (for a new log) this visit, in one step.
    const { data, error } = await supabase.rpc("save_ranking", {
      p_ranking: { id: rankingId, place_id: pid, subcategory_id: subId, feeling: s.feeling, visibility },
      p_ranks: ranks.map(({ id, rank_position, score }) => ({ id, rank_position, score })),
      p_visit: existing ? null : {},
    });
    if (error) throw error;
    // Been there now, so it no longer belongs on the 想去 list.
    await supabase.from("want_to_go").delete().eq("place_id", pid);
    try {
      localStorage.setItem(VISIBILITY_KEY, visibility);
    } catch {
      // ignore
    }
    const mine = subRanks.find((r) => r.id === rankingId)!;
    setResult(mine);
    setRank(overallRank(mine, subRanks));
    setVisitId((data as string | null) ?? null);
    setStep("done");
    onSaved(pid);
  }

  async function finish() {
    if (visitId && note.trim()) {
      await createClient().from("visits").update({ public_note: note.trim() }).eq("id", visitId);
    }
    onClose(placeId);
  }

  // ───────── 比較 ─────────
  if (step === "compare" && session && sub && category) {
    const cmp = currentComparison(session);
    const other = others.find((o) => o.id === cmp?.itemId);
    const { current, total } = progress(session);
    return (
      <Sheet label="比較排名" onClose={() => onClose(null)}>
        <p className="section-label text-center">
          {sub.name} · {current} / {total}
        </p>
        <h2 className="mt-3 text-center font-serif text-2xl font-bold">你比較喜歡哪一個?</h2>
        <div className="mt-6 flex flex-col gap-3">
          <button
            disabled={busy}
            onClick={() => choose("new")}
            className="rounded-[22px] border-2 border-ink bg-surface p-5 text-left"
          >
            <span className="text-xs font-bold" style={{ color: category.color_text }}>
              新的
            </span>
            <p className="mt-1 font-serif text-xl font-bold">{target.name}</p>
            {target.area && <p className="text-sm text-muted">{target.area}</p>}
          </button>
          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-divider" />還是<span className="h-px flex-1 bg-divider" />
          </div>
          {other && (
            <button
              disabled={busy}
              onClick={() => choose("existing")}
              className="flex items-center justify-between gap-3 rounded-[22px] border border-hairline bg-surface p-5 text-left"
            >
              <div className="min-w-0">
                <p className="truncate font-serif text-xl font-bold">{other.place.name}</p>
                {other.place.area && <p className="text-sm text-muted">{other.place.area}</p>}
              </div>
              <ScoreRing score={other.score} color={category.color_ring} />
            </button>
          )}
        </div>
        <button
          disabled={busy}
          onClick={() => choose("skip")}
          className="mx-auto mt-5 block min-h-11 text-sm font-medium text-muted underline"
        >
          很難比,差不多
        </button>
        {error && <p className="mt-2 text-center text-sm text-accent">{error}</p>}
      </Sheet>
    );
  }

  // ───────── 完成 + 補充細節 ─────────
  if (step === "done" && result && sub && category) {
    return (
      <Sheet label="完成" onClose={() => onClose(placeId)}>
        <div className="flex flex-col items-center text-center">
          <ScoreRing score={result.score} color={category.color_ring} size={96} />
          <h2 className="mt-4 font-serif text-2xl font-bold">{target.name} 已收進口袋</h2>
          <p className="mt-1 text-muted">
            在你的『{sub.name}』裡排第 {rank} 名
          </p>
        </div>
        {visitId && (
          <div className="mt-6 rounded-[22px] bg-bg p-4">
            <p className="section-label mb-2">補充細節</p>
            <label className="block">
              <span className="text-sm font-medium">筆記(朋友看得到)</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={140}
                placeholder="湯頭很濃,排隊值得"
                className="mt-2 min-h-12 w-full rounded-full border border-hairline bg-surface px-5 outline-none focus:border-ink"
              />
            </label>
            <p className="mt-2 text-xs text-muted">照片、和誰去、標籤等細節即將推出。</p>
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" onClick={() => onClose(placeId)}>
            稍後再補
          </Button>
          <Button className="flex-1" onClick={finish}>
            完成
          </Button>
        </div>
      </Sheet>
    );
  }

  // ───────── 記錄 ─────────
  return (
    <Sheet label="記錄" onClose={() => onClose(null)}>
      <p className="font-serif text-xl font-bold">{target.name}</p>
      {(target.area || target.address) && (
        <p className="text-sm text-muted">{target.area ?? target.address}</p>
      )}
      {existing && <p className="mt-1 text-sm text-accent">重新排名:這次不會新增造訪紀錄。</p>}

      <p className="section-label mb-3 mt-5">類別</p>
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <Chip
            key={c.id}
            selected={c.id === categoryId}
            dotColor={c.color_ring}
            onClick={() => {
              setCategoryId(c.id);
              setSubId(guessSubcategory(c, target));
            }}
          >
            {c.name}
          </Chip>
        ))}
      </div>

      {category && (
        <>
          <p className="section-label mb-3 mt-5">細項</p>
          <div className="flex flex-wrap gap-2">
            {category.subcategories.map((s) => (
              <Chip key={s.id} selected={s.id === subId} onClick={() => setSubId(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        </>
      )}

      <p className="section-label mb-3 mt-5">整體感覺</p>
      <div className="flex gap-2">
        {FEELINGS.map((f) => (
          <Chip key={f} selected={f === feeling} onClick={() => setFeeling(f)}>
            {FEELING_LABELS[f]}
          </Chip>
        ))}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={visibility === "friends"}
        onClick={() => setVisibility(visibility === "friends" ? "private" : "friends")}
        className="mt-5 flex min-h-12 w-full items-center justify-between gap-4 text-left"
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

      <Button className="mt-5 w-full" disabled={!subId || !feeling || busy} onClick={next}>
        {busy ? "處理中…" : needsCompare ? "下一步:比較排名" : "完成記錄"}
      </Button>
      <p className="mt-2 text-center text-xs text-muted">排名完成後可以再補充照片、筆記等細節。</p>
      {error && <p className="mt-2 text-sm text-accent">{error}</p>}
    </Sheet>
  );
}
