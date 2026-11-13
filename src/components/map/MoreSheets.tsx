"use client";

// Smaller sheets on the map: 又去了一次, 你在這裡嗎?, new custom place, and filters.
import { useEffect, useState } from "react";
import Sheet from "@/components/Sheet";
import { useTierPack } from "@/components/TierBadge";
import VisitDetailsForm from "@/components/map/VisitDetailsForm";
import { Button, Chip } from "@/components/ui";
import type { Category } from "@/lib/data";
import { loadVisit, type Visit } from "@/lib/details";
import { searchPlaces, type LatLng, type MapController, type MapPoi } from "@/lib/map";
import type { MapLog } from "@/lib/mapData";
import { targetFromPoi, targetFromSearch, type PlaceTarget } from "@/lib/placeTarget";
import { TIER_RANGES } from "@/lib/ranking";
import { createClient } from "@/lib/supabase/client";
import { TIER_PACKS, type Tier } from "@/lib/tiers";

const todayTW = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const yesterdayTW = () => new Date(Date.now() + 8 * 3600 * 1000 - 86400 * 1000).toISOString().slice(0, 10);

/** 又去了一次: add a visit without re-ranking, then the same 補充細節 as after ranking. */
export function RevisitSheet({
  ranking,
  categoryId,
  onDone,
  onClose,
}: {
  ranking: MapLog;
  categoryId: number | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const [day, setDay] = useState<"today" | "yesterday" | "pick">("today");
  const [picked, setPicked] = useState(todayTW());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [visit, setVisit] = useState<Visit | null>(null);

  async function create() {
    setBusy(true);
    const supabase = createClient();
    const visited_on = day === "today" ? todayTW() : day === "yesterday" ? yesterdayTW() : picked;
    const { data, error } = await supabase
      .from("visits")
      .insert({ ranking_id: ranking.id, place_id: ranking.place.id, visited_on })
      .select("id")
      .single();
    if (error || !data) {
      setBusy(false);
      setError("儲存失敗:" + (error?.message ?? ""));
      return;
    }
    setVisit(await loadVisit(supabase, data.id));
  }

  if (visit) {
    return (
      <Sheet label="補充細節" onClose={onDone}>
        <h2 className="font-serif text-xl font-bold">已記下這次造訪</h2>
        <p className="mb-5 mt-1 text-sm text-muted">補充細節(都可以不填)</p>
        <VisitDetailsForm visit={visit} categoryId={categoryId} onDone={onDone} onLater={onDone} />
      </Sheet>
    );
  }

  return (
    <Sheet label="又去了一次" onClose={onClose}>
      <h2 className="font-serif text-xl font-bold">又去了一次 {ranking.place.name}</h2>
      <p className="mt-1 text-sm text-muted">記下這次造訪,排名不會改變。</p>
      <p className="section-label mb-3 mt-5">造訪日期</p>
      <div className="flex flex-wrap gap-2">
        <Chip selected={day === "today"} onClick={() => setDay("today")}>今天</Chip>
        <Chip selected={day === "yesterday"} onClick={() => setDay("yesterday")}>昨天</Chip>
        <Chip selected={day === "pick"} onClick={() => setDay("pick")}>選擇日期</Chip>
      </div>
      {day === "pick" && (
        <input
          type="date"
          value={picked}
          max={todayTW()}
          onChange={(e) => setPicked(e.target.value)}
          aria-label="造訪日期"
          className="mt-3 min-h-12 rounded-full border border-hairline px-5"
        />
      )}
      <Button className="mt-5 w-full" disabled={busy} onClick={create}>
        下一步:補充細節
      </Button>
      {error && <p className="mt-2 text-sm text-accent">{error}</p>}
    </Sheet>
  );
}

/** Edit an earlier visit's details. */
export function EditVisitSheet({
  visit,
  categoryId,
  onDone,
}: {
  visit: Visit;
  categoryId: number | null;
  onDone: () => void;
}) {
  return (
    <Sheet label="編輯造訪" onClose={onDone}>
      <h2 className="mb-5 font-serif text-xl font-bold">編輯 {visit.visited_on.replaceAll("-", "/")} 的造訪</h2>
      <VisitDetailsForm visit={visit} categoryId={categoryId} onDone={onDone} onLater={onDone} laterLabel="取消" />
    </Sheet>
  );
}

function distanceLabel(a: LatLng, b: LatLng) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(toRad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  const m = 6371000 * 2 * Math.asin(Math.sqrt(h));
  return m < 1000 ? `${Math.round(m / 10) * 10} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
}

/** 你在這裡嗎?: closest not-yet-logged places, plus search. */
export function NearbySheet({
  near,
  controller,
  categories,
  onPick,
  onClose,
}: {
  near: LatLng;
  controller: MapController;
  categories: Category[];
  onPick: (t: PlaceTarget) => void;
  onClose: () => void;
}) {
  const [pois, setPois] = useState<MapPoi[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceTarget[]>([]);

  useEffect(() => {
    controller.nearbyPois(near, 12).then(setPois);
  }, [controller, near]);

  useEffect(() => {
    const q = query.trim();
    if (!q) return setResults([]);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q, near, ctrl.signal)
        .then((r) => setResults(r.map(targetFromSearch)))
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, near]);

  const color = (name: string | null | undefined) =>
    categories.find((c) => c.name === name)?.color_ring ?? "#8A8F99";

  const rows: { key: string; t: PlaceTarget; right: string }[] = query.trim()
    ? results.map((t, i) => ({ key: `s${i}`, t, right: t.area ?? "" }))
    : (pois ?? []).map((p) => ({ key: p.providerId, t: targetFromPoi(p), right: distanceLabel(near, p) }));

  return (
    <Sheet label="你在這裡嗎?" onClose={onClose}>
      <h2 className="font-serif text-xl font-bold">你在這裡嗎?</h2>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜尋地點"
        aria-label="搜尋地點"
        className="mt-3 min-h-12 w-full rounded-full border border-hairline px-5 outline-none focus:border-ink"
      />
      <ul className="mt-3">
        {!query.trim() && pois === null && <li className="py-3 text-sm text-muted">找附近的地方…</li>}
        {rows.map(({ key, t, right }) => (
          <li key={key} className="border-b border-divider last:border-0">
            <button onClick={() => onPick(t)} className="flex min-h-14 w-full items-center gap-3 text-left">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color(t.categoryName) }} />
              <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
              <span className="shrink-0 text-xs text-muted">{right}</span>
            </button>
          </li>
        ))}
        {!query.trim() && pois?.length === 0 && (
          <li className="py-3 text-sm text-muted">附近找不到地方,試試搜尋。</li>
        )}
      </ul>
      <p className="mt-4 text-center text-xs text-muted">找不到?在地圖上長按,就能新增一個地點</p>
    </Sheet>
  );
}

/** Long-press: name a new place at that point. */
export function CustomPlaceSheet({
  at,
  categories,
  onCreate,
  onClose,
}: {
  at: LatLng;
  categories: Category[];
  onCreate: (t: PlaceTarget) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [categoryName, setCategoryName] = useState<string | null>(null);

  return (
    <Sheet label="新增地點" onClose={onClose}>
      <h2 className="font-serif text-xl font-bold">在這裡新增一個地點</h2>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={100}
        placeholder="地點名稱"
        aria-label="地點名稱"
        autoFocus
        className="mt-4 min-h-12 w-full rounded-full border border-hairline px-5 outline-none focus:border-ink"
      />
      <p className="section-label mb-3 mt-5">類別</p>
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <Chip
            key={c.id}
            selected={categoryName === c.name}
            dotColor={c.color_ring}
            onClick={() => setCategoryName(c.name)}
          >
            {c.name}
          </Chip>
        ))}
      </div>
      <Button
        className="mt-5 w-full"
        disabled={!name.trim() || !categoryName}
        onClick={() =>
          onCreate({
            name: name.trim(),
            lat: at.lat,
            lng: at.lng,
            address: null,
            area: null,
            city: null,
            source: "manual",
            source_id: null,
            categoryName: categoryName as PlaceTarget["categoryName"],
          })
        }
      >
        下一步:記錄
      </Button>
    </Sheet>
  );
}

/** 條件 the map can filter by (see SPEC v2 filter sheet). 營業中 needs opening hours, which our map data lacks. */
export const CONDITIONS = [
  { id: "outlet", label: "有插座" },
  { id: "no_limit", label: "不限時" },
  { id: "pet", label: "寵物友善" },
  { id: "price500", label: "人均 500 內" },
  { id: "friends", label: "朋友去過" },
] as const;
export type ConditionId = (typeof CONDITIONS)[number]["id"];

export interface MapFilters {
  minScore: number | null;
  showPois: boolean;
  conditions: ConditionId[];
}

export const NO_FILTERS: MapFilters = { minScore: null, showPois: true, conditions: [] };

// Filtering by tier uses the hidden score: each tier starts at its range's bottom.
const TIER_OPTIONS: { tier: Tier | null; orBetter: boolean }[] = [
  { tier: null, orBetter: false },
  { tier: "S", orBetter: false },
  { tier: "A", orBetter: true },
  { tier: "B", orBetter: true },
];

/** Filter sheet. (More 條件 such as 有插座 / 不限時 arrive with place details in v2 Phase 3.) */
export function FilterSheet({
  initial,
  countFor,
  onApply,
  onClose,
}: {
  initial: MapFilters;
  countFor: (f: MapFilters) => number;
  onApply: (f: MapFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const labels = TIER_PACKS[useTierPack()].labels;
  return (
    <Sheet label="篩選" onClose={onClose} dim>
      <h2 className="font-serif text-xl font-bold">篩選</h2>
      <p className="section-label mb-3 mt-5">條件</p>
      <div className="flex flex-wrap gap-2">
        {CONDITIONS.map((c) => (
          <Chip
            key={c.id}
            selected={draft.conditions.includes(c.id)}
            onClick={() =>
              setDraft({
                ...draft,
                conditions: draft.conditions.includes(c.id)
                  ? draft.conditions.filter((x) => x !== c.id)
                  : [...draft.conditions, c.id],
              })
            }
          >
            {c.label}
          </Chip>
        ))}
      </div>
      {draft.conditions.length > 0 && (
        <p className="mt-2 text-xs text-muted">條件只看記錄過的地方(你和朋友標記的)。</p>
      )}
      <p className="section-label mb-3 mt-5">我的評級</p>
      <div className="flex flex-wrap gap-2">
        {TIER_OPTIONS.map((o) => {
          const value = o.tier ? TIER_RANGES[o.tier].bottom : null;
          return (
            <Chip
              key={o.tier ?? "all"}
              selected={draft.minScore === value}
              onClick={() => setDraft({ ...draft, minScore: value })}
            >
              {o.tier ? `${labels[o.tier]}${o.orBetter ? " 以上" : ""}` : "不限"}
            </Chip>
          );
        })}
      </div>
      <p className="section-label mb-3 mt-5">顯示</p>
      <button
        type="button"
        role="switch"
        aria-checked={draft.showPois}
        onClick={() => setDraft({ ...draft, showPois: !draft.showPois })}
        className="flex min-h-12 w-full items-center justify-between"
      >
        <span className="font-medium">還沒記錄的地方</span>
        <span className={`relative h-7 w-12 rounded-full ${draft.showPois ? "bg-ink" : "bg-hairline"}`}>
          <span
            className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
              draft.showPois ? "left-6" : "left-1"
            }`}
          />
        </span>
      </button>
      <div className="mt-6 flex gap-3">
        <Button variant="secondary" onClick={() => setDraft(NO_FILTERS)}>
          清除
        </Button>
        <Button className="flex-1" onClick={() => onApply(draft)}>
          顯示 {countFor(draft)} 個地方
        </Button>
      </div>
    </Sheet>
  );
}
