"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LogSheets from "@/components/map/LogSheets";
import {
  CustomPlaceSheet,
  EditVisitSheet,
  FilterSheet,
  NO_FILTERS,
  NearbySheet,
  RevisitSheet,
  type MapFilters,
} from "@/components/map/MoreSheets";
import PlaceCard from "@/components/map/PlaceCard";
import { dismissSheet } from "@/components/Sheet";
import { useTierPack } from "@/components/TierBadge";
import { Button, Card, Chip } from "@/components/ui";
import { loadCategories, type Category } from "@/lib/data";
import { loadPlaceFacts, loadReference, type PlaceFacts, type Visit } from "@/lib/details";
import {
  createMap,
  searchPlaces,
  type LatLng,
  type MapController,
  type MapPin,
} from "@/lib/map";
import { buildLookup, hasLocation, loadFriendLog, loadMapLogs, type MapLog } from "@/lib/mapData";
import { searchOurPlaces } from "@/lib/places";
import {
  resolveTarget,
  saveTarget,
  targetFromPoi,
  targetFromSearch,
  type PlaceTarget,
} from "@/lib/placeTarget";
import { loadSavedPlaceIds, setSaved } from "@/lib/saves";
import { createClient } from "@/lib/supabase/client";
import { TIER_COLORS, TIER_PACKS } from "@/lib/tiers";

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const TAIPEI: LatLng = { lat: 25.04, lng: 121.5654 };
const CARD_OFFSET = -140; // keep the tapped place above the bottom sheet

type SheetState =
  | { kind: "none" }
  | { kind: "card"; target: PlaceTarget }
  | { kind: "log"; target: PlaceTarget; rerank: MapLog | null }
  | { kind: "revisit"; ranking: MapLog }
  | { kind: "editVisit"; visit: Visit; target: PlaceTarget }
  | { kind: "nearby"; near: LatLng }
  | { kind: "custom"; at: LatLng }
  | { kind: "filter" };

export default function MapScreen() {
  const params = useSearchParams();
  const router = useRouter();

  // ── data ──
  const [categories, setCategories] = useState<Category[]>([]);
  const [mine, setMine] = useState<MapLog[]>([]);
  const [friend, setFriend] = useState<MapLog | null>(null);
  const [wantIds, setWantIds] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  // ── ui ──
  const [sheet, setSheet] = useState<SheetState>({ kind: "none" });
  const [chip, setChip] = useState<string | null>(null);
  const [filters, setFilters] = useState<MapFilters>(NO_FILTERS);
  // For 條件 filters: facts per place (counts from everyone), and places mutual friends have shared.
  const [facts, setFacts] = useState<Map<string, PlaceFacts>>(new Map());
  const [friendPlaces, setFriendPlaces] = useState<Set<string>>(new Set());
  const [conditionIds, setConditionIds] = useState<{ outlet: number[]; noLimit: number[]; pet: number[] }>({
    outlet: [],
    noLimit: [],
    pet: [],
  });
  const [query, setQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<PlaceTarget[]>([]);
  const [userLoc, setUserLoc] = useState<LatLng | null>(null);
  const [placing, setPlacing] = useState<MapLog | null>(null);
  const [toast, setToast] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapController | null>(null);
  const didStart = useRef(false);

  const lookup = useMemo(() => buildLookup(categories), [categories]);
  const myUserId = useRef("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const reloadMine = useCallback(async () => {
    const list = await loadMapLogs(createClient(), myUserId.current);
    setMine(list);
    setRefreshKey((k) => k + 1); // place cards reload their visits
    return list;
  }, []);

  // ── load data ──
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      myUserId.current = data.user?.id ?? "";
      const friendLogId = params.get("log");
      const [cats, list, want, friendLog] = await Promise.all([
        loadCategories(supabase),
        loadMapLogs(supabase, myUserId.current),
        loadSavedPlaceIds(supabase),
        friendLogId ? loadFriendLog(supabase, friendLogId) : Promise.resolve(null),
      ]);
      setCategories(cats);
      setMine(list);
      setWantIds(want);
      // A friend's place you've ranked yourself shows as yours.
      if (friendLog && !list.some((l) => l.id === friendLog.id)) setFriend(friendLog);
      setLoaded(true);
    })().catch((e) => setError("讀取資料失敗:" + (e as Error).message));
    // Only on first open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── place helpers ──
  const rankingForPlace = useCallback(
    (placeId: string | undefined) => (placeId ? mine.find((r) => r.place.id === placeId) ?? null : null),
    [mine],
  );

  const targetFromRanking = useCallback(
    (r: MapLog): PlaceTarget => ({
      id: r.place.id,
      name: r.place.name,
      lat: r.place.lat,
      lng: r.place.lng,
      address: null,
      area: r.place.area,
      city: null,
      source: r.place.source,
      source_id: null,
      categoryName: (lookup.categoryOfSub.get(r.subcategory_id)?.name ?? null) as PlaceTarget["categoryName"],
    }),
    [lookup],
  );

  const openCard = useCallback(
    (t: PlaceTarget, fly = true) => {
      setSheet({ kind: "card", target: t });
      setQuery("");
      const ranking = rankingForPlace(t.id) ?? (friend && friend.place.id === t.id ? friend : null);
      map?.setSelectedPin(ranking?.id ?? null);
      map?.setSelectedPoi(!ranking && t.lat !== null && t.lng !== null ? { lat: t.lat, lng: t.lng } : null);
      if (fly && t.lat !== null && t.lng !== null) {
        map?.flyTo({ lat: t.lat, lng: t.lng }, { offsetY: CARD_OFFSET });
      }
    },
    [map, rankingForPlace, friend],
  );

  const closeSheet = useCallback(() => {
    setSheet({ kind: "none" });
    map?.setSelectedPin(null);
    map?.setSelectedPoi(null);
  }, [map]);

  // Map callbacks are created once, so they read the latest handlers from here.
  const handlers = useRef<{
    pinTap: (id: string) => void;
    poiTap: (t: PlaceTarget) => void;
    backgroundTap: () => void;
    longPress: (at: LatLng) => void;
  }>({ pinTap: () => {}, poiTap: () => {}, backgroundTap: () => {}, longPress: () => {} });
  handlers.current = {
    pinTap: (id) => {
      const r = mine.find((x) => x.id === id) ?? (friend?.id === id ? friend : null);
      if (r) openCard(targetFromRanking(r), false);
    },
    poiTap: async (t) => {
      openCard(t, false);
      const resolved = await resolveTarget(createClient(), t);
      if (resolved.id) openCard(resolved, false);
    },
    backgroundTap: () => {
      // Slide the card away (it calls closeSheet when the animation ends).
      if (sheet.kind === "card") dismissSheet();
    },
    longPress: (at) => {
      if (!placing) setSheet({ kind: "custom", at });
    },
  };

  // ── create the map once categories are known (POI colors come from them) ──
  // Keyed on the colors only, so adding a 細項 doesn't rebuild the map.
  const colorsKey = useMemo(
    () =>
      categories.length
        ? JSON.stringify(Object.fromEntries(categories.map((c) => [c.name, { ring: c.color_ring, text: c.color_text }])))
        : "",
    [categories],
  );
  useEffect(() => {
    if (!KEY || !containerRef.current || !colorsKey) return;
    let controller: MapController | null = null;
    let cancelled = false;
    const colors = JSON.parse(colorsKey) as Record<string, { ring: string; text: string }>;
    createMap(
      containerRef.current,
      { center: TAIPEI, zoom: 12, categoryColors: colors },
      {
        pinTap: (id) => handlers.current.pinTap(id),
        poiTap: (poi) => handlers.current.poiTap(targetFromPoi(poi)),
        backgroundTap: () => handlers.current.backgroundTap(),
        longPress: (at) => handlers.current.longPress(at),
      },
    ).then((c) => {
      if (cancelled) c.destroy();
      else {
        controller = c;
        setMap(c);
      }
    });
    return () => {
      cancelled = true;
      controller?.destroy();
    };
  }, [colorsKey]);

  // ── facts for the 條件 filters (only loaded once someone opens the filter sheet) ──
  const [wantFacts, setWantFacts] = useState(false);
  useEffect(() => {
    if (!wantFacts || mine.length === 0) return;
    const supabase = createClient();
    const ids = mine.map((r) => r.place.id);
    loadPlaceFacts(supabase, ids).then(setFacts);
    // The database only returns friends' rankings you're allowed to see.
    supabase
      .from("rankings")
      .select("place_id")
      .in("place_id", ids)
      .neq("user_id", myUserId.current)
      .then(({ data }) => setFriendPlaces(new Set((data ?? []).map((r) => r.place_id))));
    loadReference(supabase).then(({ labels, attributes }) =>
      setConditionIds({
        outlet: attributes.filter((a) => a.name === "有插座").map((a) => a.id),
        noLimit: attributes.filter((a) => a.name === "不限時").map((a) => a.id),
        pet: labels.filter((l) => l.name === "寵物友善").map((l) => l.id),
      }),
    );
  }, [wantFacts, mine, refreshKey]);

  const meetsConditions = useCallback(
    (r: MapLog, f: MapFilters) => {
      const fact = facts.get(r.place.id);
      return f.conditions.every((c) => {
        if (c === "friends") return friendPlaces.has(r.place.id);
        if (!fact) return false;
        if (c === "outlet") return fact.attribute_ids.some((id) => conditionIds.outlet.includes(id));
        if (c === "no_limit") return fact.attribute_ids.some((id) => conditionIds.noLimit.includes(id));
        if (c === "pet") return fact.label_ids.some((id) => conditionIds.pet.includes(id));
        if (c === "price500") return fact.price_band === "under_200" || fact.price_band === "200_500";
        return true;
      });
    },
    [facts, friendPlaces, conditionIds],
  );

  // ── what to draw ──
  const matchesChip = useCallback(
    (r: MapLog) => !chip || lookup.categoryOfSub.get(r.subcategory_id)?.name === chip,
    [chip, lookup],
  );
  const pinsFor = useCallback(
    (f: MapFilters) =>
      [...mine, ...(friend ? [friend] : [])].filter(
        (r) =>
          hasLocation(r) && matchesChip(r) && (!f.minScore || r.score >= f.minScore) && meetsConditions(r, f),
      ),
    [mine, friend, matchesChip, meetsConditions],
  );
  const visible = useMemo(() => pinsFor(filters), [pinsFor, filters]);

  const tierPack = useTierPack();
  useEffect(() => {
    if (!map) return;
    map.setPins(
      visible.flatMap((r): MapPin[] => {
        const cat = lookup.categoryOfSub.get(r.subcategory_id);
        if (!cat) return [];
        return [
          {
            id: r.id,
            lat: r.place.lat!,
            lng: r.place.lng!,
            name: r.place.name,
            badge: { text: TIER_PACKS[tierPack].labels[r.tier], ...TIER_COLORS[r.tier] },
            area: r.place.area,
            categoryId: cat.id,
            categoryName: cat.name,
            ring: cat.color_ring,
            text: cat.color_text,
          },
        ];
      }),
    );
  }, [map, visible, lookup, tierPack]);

  useEffect(() => {
    map?.setPoiFilter({
      // 條件 only know about logged places, so not-yet-logged spots hide while they're on.
      visible: filters.showPois && !placing && filters.conditions.length === 0,
      categoryName: chip,
      hideNames: mine.map((r) => r.place.name),
    });
  }, [map, filters.showPois, filters.conditions.length, chip, mine, placing]);

  // ── first view: a place from the link, or all your places ──
  useEffect(() => {
    if (!map || !loaded || didStart.current) return;
    didStart.current = true;
    const placeId = params.get("place");
    (async () => {
      if (friend) {
        openCard(targetFromRanking(friend));
        return;
      }
      if (placeId) {
        const r = mine.find((x) => x.place.id === placeId);
        if (r && params.get("locate") && !hasLocation(r)) {
          setPlacing(r);
          return;
        }
        let t: PlaceTarget | null = r ? targetFromRanking(r) : null;
        if (!t) {
          const { data } = await createClient()
            .from("places")
            .select("id, name, lat, lng, address, area, city, source, source_id")
            .eq("id", placeId)
            .maybeSingle();
          t = (data as PlaceTarget) ?? null;
        }
        if (t) {
          if (t.lat !== null && t.lng !== null) map.flyTo({ lat: t.lat, lng: t.lng }, { zoom: 16, offsetY: CARD_OFFSET, instant: true });
          if (params.get("record") && !r) setSheet({ kind: "log", target: t, rerank: null });
          else openCard(t, false);
          return;
        }
      }
      map.fitTo(mine.filter(hasLocation).map((r) => ({ lat: r.place.lat!, lng: r.place.lng! })));
    })();
    // Clean the URL so refreshing doesn't reopen sheets.
    if (params.toString()) router.replace("/map", { scroll: false });
  }, [map, loaded, mine, friend, params, router, openCard, targetFromRanking]);

  // ── search ──
  useEffect(() => {
    const q = query.trim();
    if (!q) return setRemoteResults([]);
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const near = map?.getCenter();
      const [ours, remote] = await Promise.all([
        searchOurPlaces(createClient(), q),
        searchPlaces(q, near, ctrl.signal).catch(() => []),
      ]);
      const ourIds = new Set(ours.map((p) => p.source_id).filter(Boolean));
      setRemoteResults([
        ...ours.filter((p) => !mine.some((r) => r.place.id === p.id)),
        ...remote.filter((r) => !ourIds.has(r.providerId)).map(targetFromSearch),
      ]);
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, map, mine]);

  const myMatches = query.trim()
    ? mine.filter((r) => r.place.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 4)
    : [];

  // ── actions ──
  async function toggleWant(t: PlaceTarget) {
    const supabase = createClient();
    const placeId = await saveTarget(supabase, t);
    const next = !wantIds.has(placeId);
    const copy = new Set(wantIds);
    if (next) copy.add(placeId);
    else copy.delete(placeId);
    setWantIds(copy);
    setSheet({ kind: "card", target: { ...t, id: placeId } });
    try {
      await setSaved(supabase, placeId, next);
      showToast(next ? "已加到想去" : "已從想去移除");
    } catch {
      setWantIds(wantIds);
    }
  }

  function locateMe() {
    if (!window.isSecureContext || !navigator.geolocation) {
      showToast("定位需要 https 連線");
      return;
    }
    // Live location is only used to draw the dot and find nearby places. It is never saved or shared.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLoc(at);
        map?.showUserLocation(at);
        map?.flyTo(at, { zoom: 16 });
      },
      (err) =>
        showToast(err.code === err.PERMISSION_DENIED ? "你沒有允許定位,可以在瀏覽器設定裡開啟。" : "找不到你的位置"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function recordHere() {
    setSheet({ kind: "nearby", near: userLoc ?? map?.getCenter() ?? TAIPEI });
  }

  async function confirmPlacement() {
    if (!placing || !map) return;
    const { lat, lng } = map.getCenter();
    const { data, error } = await createClient()
      .from("places")
      .update({ lat, lng })
      .eq("id", placing.place.id)
      .select("id");
    if (error || !data?.length) {
      showToast("無法儲存位置");
      return;
    }
    const list = await reloadMine();
    const r = list.find((x) => x.id === placing.id);
    setPlacing(null);
    if (r) openCard(targetFromRanking(r), false);
  }

  if (!KEY) {
    return (
      <Card className="mt-10 p-6">
        <p className="font-serif text-lg font-bold">還差 MapTiler 金鑰</p>
        <p className="mt-2 text-sm text-muted">請把 NEXT_PUBLIC_MAPTILER_KEY 加進 .env.local(見 SETUP.md)。</p>
      </Card>
    );
  }

  const filterCount = (filters.minScore ? 1 : 0) + (filters.showPois ? 0 : 1) + filters.conditions.length;
  const cardTarget = sheet.kind === "card" ? sheet.target : null;
  const cardMine = cardTarget ? rankingForPlace(cardTarget.id) : null;
  const cardFriend = cardTarget && friend && friend.place.id === cardTarget.id ? friend : null;

  return (
    <div className="fixed left-1/2 top-[env(safe-area-inset-top)] bottom-[calc(65px+env(safe-area-inset-bottom))] w-full max-w-[430px] -translate-x-1/2 overflow-clip">
      {/* MapLibre's CSS sets position on its own element, so it fills a wrapper instead. */}
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {placing ? (
        <>
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
            <div className="relative h-10 w-10">
              <span className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-ink" />
              <span className="absolute left-0 top-1/2 h-0.5 w-full -translate-y-1/2 bg-ink" />
            </div>
          </div>
          <Card className="absolute left-3 right-3 top-3 z-20 p-4">
            <p className="text-sm">
              移動地圖,讓十字對準<b className="font-serif">「{placing.place.name}」</b>
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" onClick={() => setPlacing(null)}>
                取消
              </Button>
              <Button className="flex-1" onClick={confirmPlacement}>
                確定位置
              </Button>
            </div>
          </Card>
        </>
      ) : (
        <div className="absolute left-0 right-0 top-3 z-20">
          {/* Search + filter */}
          <div className="flex gap-2 px-3">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋地點、標籤"
              aria-label="搜尋地點、標籤"
              className="min-h-12 min-w-0 flex-1 rounded-2xl bg-surface px-4 shadow-[0_6px_20px_rgba(30,36,51,0.1)] outline-none"
            />
            <button
              onClick={() => {
                setWantFacts(true);
                setSheet({ kind: "filter" });
              }}
              aria-label={`篩選${filterCount ? `(已選 ${filterCount} 項)` : ""}`}
              className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-white shadow-[0_6px_20px_rgba(30,36,51,0.15)]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M4 7h16M7 12h10M10 17h4" />
              </svg>
              {filterCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold">
                  {filterCount}
                </span>
              )}
            </button>
          </div>

          {/* Search results */}
          {query.trim() ? (
            <ul className="mx-3 mt-2 max-h-80 overflow-y-auto rounded-2xl bg-surface shadow-[0_6px_20px_rgba(30,36,51,0.1)]">
              {myMatches.map((r) => (
                <li key={r.id} className="border-b border-divider last:border-0">
                  <button
                    onClick={() => openCard(targetFromRanking(r))}
                    className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left"
                  >
                    <span className="truncate font-medium">{r.place.name}</span>
                    <span className="shrink-0 text-xs text-muted">我的 · {TIER_PACKS[tierPack].labels[r.tier]}</span>
                  </button>
                </li>
              ))}
              {remoteResults.map((t, i) => (
                <li key={t.id ?? t.source_id ?? i} className="border-b border-divider last:border-0">
                  <button
                    onClick={() => openCard(t)}
                    className="flex min-h-12 w-full flex-col items-start justify-center px-4 py-2 text-left"
                  >
                    <span className="font-medium">{t.name}</span>
                    {(t.address || t.area) && <span className="text-xs text-muted">{t.address ?? t.area}</span>}
                  </button>
                </li>
              ))}
              {myMatches.length === 0 && remoteResults.length === 0 && (
                <li className="px-4 py-3 text-sm text-muted">搜尋中…</li>
              )}
            </ul>
          ) : (
            /* Category chips */
            <div className="mt-2 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
              <Chip selected={!chip} onClick={() => setChip(null)}>
                全部
              </Chip>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  selected={chip === c.name}
                  dotColor={c.color_ring}
                  onClick={() => setChip(chip === c.name ? null : c.name)}
                >
                  <span className="whitespace-nowrap">{c.name}</span>
                </Chip>
              ))}
            </div>
          )}
          {error && <p className="mx-3 mt-2 rounded-2xl bg-surface px-4 py-2 text-sm text-accent">{error}</p>}
        </div>
      )}

      {/* Zoom + locate */}
      <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2">
        <div className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_6px_20px_rgba(30,36,51,0.1)]">
          <button onClick={() => map?.zoomIn()} aria-label="放大" className="flex h-11 w-11 items-center justify-center text-xl">
            +
          </button>
          <span className="mx-2 h-px bg-divider" />
          <button onClick={() => map?.zoomOut()} aria-label="縮小" className="flex h-11 w-11 items-center justify-center text-xl">
            −
          </button>
        </div>
        <button
          onClick={locateMe}
          aria-label="定位我的位置"
          className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface text-location shadow-[0_6px_20px_rgba(30,36,51,0.1)]"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      </div>

      {/* ＋ 記錄這裡 */}
      {sheet.kind === "none" && !placing && map && (
        <button
          onClick={recordHere}
          className="absolute bottom-4 right-3 z-20 flex min-h-12 items-center gap-1 rounded-full bg-ink px-5 text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(30,36,51,0.25)]"
        >
          <span className="text-lg leading-none">＋</span> 記錄這裡
        </button>
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 z-40 flex justify-center">
          <p className="rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg">{toast}</p>
        </div>
      )}

      {/* ── Sheets ── */}
      {cardTarget && (
        <PlaceCard
          target={cardTarget}
          lookup={lookup}
          categories={categories}
          mine={cardMine}
          friend={cardFriend}
          myRankings={mine}
          isWant={!!cardTarget.id && wantIds.has(cardTarget.id)}
          onLog={() => setSheet({ kind: "log", target: cardTarget, rerank: null })}
          onToggleWant={() => toggleWant(cardTarget)}
          onRevisit={() => cardMine && setSheet({ kind: "revisit", ranking: cardMine })}
          onRerank={() => cardMine && setSheet({ kind: "log", target: cardTarget, rerank: cardMine })}
          onClose={closeSheet}
          myUserId={myUserId.current}
          refreshKey={refreshKey}
          onEditVisit={(v) => setSheet({ kind: "editVisit", visit: v, target: cardTarget })}
        />
      )}

      {sheet.kind === "log" && (
        <LogSheets
          key={sheet.target.id ?? sheet.target.source_id ?? sheet.target.name}
          target={sheet.target}
          categories={categories}
          myRankings={mine}
          existing={sheet.rerank}
          onSubcategoryAdded={(added) =>
            setCategories((cats) =>
              cats.map((c) =>
                c.id === added.category_id && !c.subcategories.some((s) => s.id === added.id)
                  ? { ...c, subcategories: [...c.subcategories, added] }
                  : c,
              ),
            )
          }
          onSaved={() => {
            reloadMine();
            setWantIds((ids) => {
              const copy = new Set(ids);
              if (sheet.target.id) copy.delete(sheet.target.id);
              return copy;
            });
          }}
          onClose={async (placeId) => {
            if (!placeId) return openCard(sheet.target, false);
            const list = await reloadMine();
            const r = list.find((x) => x.place.id === placeId);
            if (r) {
              setSheet({ kind: "card", target: targetFromRanking(r) });
              map?.setSelectedPoi(null);
              map?.setSelectedPin(r.id);
            } else openCard({ ...sheet.target, id: placeId }, false);
          }}
        />
      )}

      {sheet.kind === "revisit" && (
        <RevisitSheet
          ranking={sheet.ranking}
          categoryId={lookup.categoryOfSub.get(sheet.ranking.subcategory_id)?.id ?? null}
          onClose={() => openCard(targetFromRanking(sheet.ranking), false)}
          onDone={async () => {
            showToast("已記下這次造訪");
            await reloadMine();
            openCard(targetFromRanking(sheet.ranking), false);
          }}
        />
      )}

      {sheet.kind === "editVisit" && (
        <EditVisitSheet
          visit={sheet.visit}
          categoryId={
            lookup.categoryOfSub.get(rankingForPlace(sheet.target.id)?.subcategory_id ?? -1)?.id ?? null
          }
          onDone={async () => {
            await reloadMine();
            openCard(sheet.target, false);
          }}
        />
      )}

      {sheet.kind === "nearby" && map && (
        <NearbySheet
          near={sheet.near}
          controller={map}
          categories={categories}
          onPick={async (t) => {
            const resolved = await resolveTarget(createClient(), t);
            const r = rankingForPlace(resolved.id);
            if (r) openCard(targetFromRanking(r));
            else {
              setSheet({ kind: "log", target: resolved, rerank: null });
              if (t.lat !== null && t.lng !== null) {
                map.setSelectedPoi({ lat: t.lat, lng: t.lng });
                map.flyTo({ lat: t.lat, lng: t.lng }, { offsetY: CARD_OFFSET });
              }
            }
          }}
          onClose={closeSheet}
        />
      )}

      {sheet.kind === "custom" && (
        <CustomPlaceSheet
          at={sheet.at}
          categories={categories}
          onCreate={(t) => {
            map?.setSelectedPoi(sheet.at);
            setSheet({ kind: "log", target: t, rerank: null });
          }}
          onClose={closeSheet}
        />
      )}

      {sheet.kind === "filter" && (
        <FilterSheet
          initial={filters}
          countFor={(f) => pinsFor(f).length}
          onApply={(f) => {
            setFilters(f);
            closeSheet();
          }}
          onClose={closeSheet}
        />
      )}
    </div>
  );
}
