"use client";

import { useEffect, useMemo, useState } from "react";
import Sheet from "@/components/Sheet";
import SubcategoryPicker from "@/components/map/SubcategoryPicker";
import VisitDetailsForm from "@/components/map/VisitDetailsForm";
import { TierBadge, useTierPack } from "@/components/TierBadge";
import { Button, Chip } from "@/components/ui";
import { createSubcategory, newId, type Category, type Subcategory } from "@/lib/data";
import { loadReference, loadVisit, pickable, type Attribute, type Visit } from "@/lib/details";
import type { MapLog } from "@/lib/mapData";
import { guessSubcategory, saveTarget, type PlaceTarget } from "@/lib/placeTarget";
import {
  TIERS,
  answer,
  buildGroups,
  currentComparison,
  overallRank,
  placeAtBottom,
  placeNewItem,
  progress,
  recompute,
  startSession,
  type Choice,
  type RankUpdate,
  type Session,
  type Tier,
} from "@/lib/ranking";
import { createClient } from "@/lib/supabase/client";
import { TIER_COLORS, TIER_HINTS, TIER_PACKS, tierPhrase } from "@/lib/tiers";

type Visibility = "private" | "friends";
const VISIBILITY_KEY = "koudai_visibility";

/**
 * 記錄 (pick a tier) → optional 比較 (sort inside the tier) → 完成, as sheets over the map.
 * `existing` = re-ranking a place you already ranked (「重新排名」): no new visit is added.
 */
export default function LogSheets({
  target,
  categories,
  myRankings,
  existing,
  onSaved,
  onClose,
  onSubcategoryAdded,
}: {
  target: PlaceTarget;
  categories: Category[];
  myRankings: MapLog[];
  existing: MapLog | null;
  /** Called right after saving, so the map can show the new badge behind the sheet. */
  onSaved: (placeId: string) => void;
  /** Called when the user leaves the done sheet (or cancels). */
  onClose: (placeId: string | null) => void;
  /** A new 細項 was added from the search, so the map screen can know about it. */
  onSubcategoryAdded: (sub: Subcategory) => void;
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
  const [tier, setTier] = useState<Tier | null>(existing?.tier ?? null);
  // FR-06 quick tags (這家…): only when logging a new visit; editable later in 補充細節.
  const [allTags, setAllTags] = useState<Attribute[]>([]);
  const [quickTags, setQuickTags] = useState<number[]>([]);
  useEffect(() => {
    if (existing) return;
    loadReference(createClient())
      .then((r) => setAllTags(r.attributes))
      .catch(() => {});
  }, [existing]);
  const pack = useTierPack();
  const labels = TIER_PACKS[pack].labels;
  const [visibility, setVisibility] = useState<Visibility>(existing?.visibility ?? "private");

  // Compare
  const [placeId, setPlaceId] = useState<string | null>(target.id ?? null);
  const [others, setOthers] = useState<MapLog[]>([]);
  const [session, setSession] = useState<Session | null>(null);

  // Done
  const [result, setResult] = useState<RankUpdate | null>(null);
  const [rank, setRank] = useState(0);
  const [visit, setVisit] = useState<Visit | null>(null);

  useEffect(() => {
    if (existing) return; // keep the ranking's own setting
    try {
      if (localStorage.getItem(VISIBILITY_KEY) === "friends") setVisibility("friends");
    } catch {
      // storage unavailable — keep the default
    }
  }, [existing]);

  const category = categories.find((c) => c.id === categoryId) ?? null;
  const usedCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of myRankings) counts.set(r.subcategory_id, (counts.get(r.subcategory_id) ?? 0) + 1);
    return counts;
  }, [myRankings]);
  const sub = category?.subcategories.find((s) => s.id === subId) ?? null;
  const categoryTags = useMemo(
    () => pickable(allTags.filter((t) => t.category_id === categoryId)),
    [allTags, categoryId],
  );

  // Other places in the same 細項 + tier: only then can the new one be sorted among them.
  const sameTier =
    subId && tier
      ? myRankings.filter((r) => r.subcategory_id === subId && r.tier === tier && r.place.id !== placeId).length
      : 0;

  /**
   * Quick save: a new place goes to the bottom of its tier.
   * Re-ranking without changing 細項 or tier keeps the place where it was.
   */
  function quickPlacement(s: Session, list: MapLog[]): Session {
    if (s.placement) return s;
    if (existing && existing.subcategory_id === subId && existing.tier === s.tier) {
      const index = buildGroups(list, s.tier).filter((g) => {
        const pos = list.find((r) => r.id === g[0])!.rank_position;
        return pos < existing.rank_position;
      }).length;
      return { ...s, placement: { kind: "insert", index } };
    }
    return placeAtBottom(s);
  }

  async function next(sort: boolean) {
    if (!subId || !tier) return;
    setBusy(true);
    setError("");
    try {
      const pid = await saveTarget(createClient(), target);
      setPlaceId(pid);
      const list = myRankings.filter((r) => r.subcategory_id === subId && r.place.id !== pid);
      setOthers(list);
      const s = startSession(list, tier);
      if (!sort || s.placement) await save(quickPlacement(s, list), pid, list);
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
    const subRanks = placeNewItem(list, rankingId, s.tier, s.placement!);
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
      p_ranking: { id: rankingId, place_id: pid, subcategory_id: subId, tier: s.tier, visibility },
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
    const visitId = (data as string | null) ?? null;
    const tagsForCategory = new Set(categoryTags.map((t) => t.id));
    const chosen = quickTags.filter((id) => tagsForCategory.has(id));
    if (visitId && chosen.length) {
      // Not worth failing the whole log over: the tags can be added again in 補充細節.
      await supabase.from("visit_attributes").insert(chosen.map((attribute_id) => ({ visit_id: visitId, attribute_id })));
    }
    if (visitId) setVisit(await loadVisit(supabase, visitId));
    setStep("done");
    onSaved(pid);
  }

  // ───────── 比較 ─────────
  if (step === "compare" && session && sub && category) {
    const cmp = currentComparison(session);
    const other = others.find((o) => o.id === cmp?.itemId);
    const { current, total } = progress(session);
    return (
      <Sheet label="比較排名" onClose={() => onClose(null)}>
        <p className="section-label text-center">
          {sub.name} · {labels[session.tier]} · {current} / {total}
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
              <TierBadge tier={other.tier} size={44} />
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
          <div className="stamp-in">
            <TierBadge tier={result.tier} size={96} />
          </div>
          <h2 className="mt-4 font-serif text-2xl font-bold">{target.name} 已收進口袋</h2>
          <p className="mt-1 text-muted">
            {tierPhrase(result.tier, pack)} · 在你的『{sub.name}』裡排第 {rank} 名
          </p>
        </div>
        {visit ? (
          <div className="mt-6">
            <p className="section-label mb-3 text-center">補充細節(都可以不填)</p>
            <VisitDetailsForm
              visit={visit}
              categoryId={category.id}
              onDone={() => onClose(placeId)}
              onLater={() => onClose(placeId)}
            />
          </div>
        ) : (
          <Button className="mt-6 w-full" onClick={() => onClose(placeId)}>
            完成
          </Button>
        )}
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
          <SubcategoryPicker
            key={category.id}
            category={category}
            selectedId={subId}
            guessId={guessSubcategory(category, target)}
            usedCounts={usedCounts}
            onSelect={setSubId}
            onCreate={async (name) => {
              const created = await createSubcategory(createClient(), category.id, name);
              onSubcategoryAdded(created);
              return created;
            }}
          />
        </>
      )}

      <p className="section-label mb-3 mt-5">評級</p>
      <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="評級">
        {TIERS.map((t) => {
          const on = t === tier;
          const c = TIER_COLORS[t];
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTier(t)}
              className="flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 px-1 transition-transform active:scale-95"
              style={{
                background: on ? c.bg : "var(--color-surface)",
                borderColor: on ? c.border : "var(--color-hairline)",
                color: on ? c.fg : "var(--color-ink)",
              }}
            >
              <span className={`font-serif font-bold leading-tight ${labels[t].length > 1 ? "text-sm" : "text-2xl"}`}>
                {labels[t]}
              </span>
              <span className="text-[11px] leading-tight opacity-80">{TIER_HINTS[t]}</span>
            </button>
          );
        })}
      </div>

      {!existing && categoryTags.length > 0 && (
        <>
          <p className="section-label mb-2 mt-5">
            這家… <span className="font-normal normal-case tracking-normal text-muted">(可不選)</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {categoryTags.map((t) => (
              <Chip
                key={t.id}
                selected={quickTags.includes(t.id)}
                onClick={() =>
                  setQuickTags((q) => (q.includes(t.id) ? q.filter((x) => x !== t.id) : [...q, t.id]))
                }
              >
                {t.name}
              </Chip>
            ))}
          </div>
        </>
      )}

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

      <Button className="mt-5 w-full" disabled={!subId || !tier || busy} onClick={() => next(false)}>
        {busy ? "處理中…" : "完成記錄"}
      </Button>
      {sameTier > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => next(true)}
          className="mx-auto mt-2 block min-h-11 text-sm font-medium text-muted underline"
        >
          和同一層的 {sameTier} 個地方比一比,排出順序
        </button>
      )}
      <p className="mt-2 text-center text-xs text-muted">記錄完成後可以再補充照片、筆記等細節。</p>
      {error && <p className="mt-2 text-sm text-accent">{error}</p>}
    </Sheet>
  );
}
