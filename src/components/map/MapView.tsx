"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MLMap, Marker } from "maplibre-gl";
import FilterDrawer from "@/components/map/FilterDrawer";
import { Button, Card, ScoreRing } from "@/components/ui";
import { loadCategories, type Category } from "@/lib/data";
import {
  NO_FILTERS,
  buildLookup,
  directionsUrl,
  filterCount,
  hasLocation,
  loadFriendLog,
  loadMapLogs,
  matches,
  type Filters,
  type MapLog,
} from "@/lib/mapData";
import {
  createClusterElement,
  createPinElement,
  fillCluster,
  mostCommon,
  setPinSelected,
  type PinInfo,
} from "@/lib/mapMarkers";
import { buildMapStyle } from "@/lib/mapStyle";
import { overallRank } from "@/lib/ranking";
import { loadSavedPlaceIds, setSaved } from "@/lib/saves";
import { createClient } from "@/lib/supabase/client";

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const TAIPEI: [number, number] = [121.5654, 25.04];

type MarkerEntry = { marker: Marker; el: HTMLElement; info?: PinInfo; logId?: string };

export default function MapView() {
  const params = useSearchParams();
  const focusPlaceId = params.get("place");
  const focusLogId = params.get("log"); // a friend's place from the feed

  // ── data ──
  const [categories, setCategories] = useState<Category[]>([]);
  const [logs, setLogs] = useState<MapLog[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  // ── ui state ──
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [query, setQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerKey, setDrawerKey] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [missingOpen, setMissingOpen] = useState(false);
  const [placing, setPlacing] = useState<MapLog | null>(null);
  const [notice, setNotice] = useState("");
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  // ── map objects (not React state: MapLibre manages them) ──
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const mlRef = useRef<typeof import("maplibre-gl") | null>(null);
  const markersRef = useRef(new Map<string, MarkerEntry>());
  const locationMarkerRef = useRef<Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const didInitialView = useRef(false);

  const lookup = useMemo(() => buildLookup(categories), [categories]);
  const visible = useMemo(
    () => logs.filter((l) => hasLocation(l) && matches(l, filters, query, lookup)),
    [logs, filters, query, lookup],
  );
  const missing = useMemo(() => logs.filter((l) => !hasLocation(l) && !l.ownerName), [logs]);
  const selected = logs.find((l) => l.id === selectedId) ?? null;

  // Latest values for MapLibre callbacks, which are created once.
  const latest = useRef({ logs, lookup, categories, selectedId });
  latest.current = { logs, lookup, categories, selectedId };

  // ── load data ──
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      const [cats, mapLogs, saved] = await Promise.all([
        loadCategories(supabase),
        loadMapLogs(supabase, data.user?.id ?? ""),
        loadSavedPlaceIds(supabase),
      ]);
      // Opened from a friend's feed card: add their place to the map too.
      if (focusLogId && !mapLogs.some((l) => l.id === focusLogId)) {
        const friendLog = await loadFriendLog(supabase, focusLogId);
        if (friendLog) mapLogs.push(friendLog);
      }
      setCategories(cats);
      setSavedIds(saved);
      setLogs(mapLogs);
      setLoaded(true);
    })().catch((e) => setError("讀取資料失敗:" + (e as Error).message));
  }, [focusLogId]);

  // ── draw pins + clusters for whatever the map currently shows ──
  const updateMarkers = useCallback(() => {
    const map = mapRef.current;
    const ml = mlRef.current;
    if (!map || !ml || !map.getSource("places") || !map.isSourceLoaded("places")) return;
    const source = map.getSource("places") as GeoJSONSource;
    const { logs, lookup, categories, selectedId } = latest.current;
    const markers = markersRef.current;
    const keep = new Set<string>();

    for (const f of map.querySourceFeatures("places")) {
      const p = f.properties as Record<string, unknown>;
      const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];

      if (p.cluster) {
        const clusterId = p.cluster_id as number;
        const key = `c${clusterId}`;
        if (keep.has(key)) continue;
        keep.add(key);
        if (markers.has(key)) continue;
        const count = p.point_count as number;
        const el = createClusterElement(count, async () => {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          map.easeTo({ center: coords, zoom: zoom + 0.5 });
        });
        source
          .getClusterLeaves(clusterId, count, 0)
          .then((leaves) => {
            const area = mostCommon(leaves.map((l) => l.properties?.area as string | null));
            const catId = mostCommon(leaves.map((l) => l.properties?.catId as number));
            const color = categories.find((c) => c.id === catId)?.color_ring ?? "#5C6270";
            fillCluster(el, color, area);
          })
          .catch(() => {});
        markers.set(key, { el, marker: new ml.Marker({ element: el }).setLngLat(coords).addTo(map) });
      } else {
        const logId = p.logId as string;
        const key = `p${logId}`;
        if (keep.has(key)) continue;
        keep.add(key);
        if (markers.has(key)) continue;
        const log = logs.find((l) => l.id === logId);
        const cat = log && lookup.categoryOfSub.get(log.subcategory_id);
        if (!log || !cat) continue;
        const info: PinInfo = {
          name: log.place.name,
          score: log.score,
          categoryName: cat.name,
          ring: cat.color_ring,
          text: cat.color_text,
        };
        const el = createPinElement(info, () => {
          setSelectedId(logId);
          map.easeTo({ center: coords, offset: [0, -90] });
        });
        setPinSelected(el, info, selectedId === logId);
        markers.set(key, {
          el,
          info,
          logId,
          marker: new ml.Marker({ element: el, offset: [0, 7] }).setLngLat(coords).addTo(map),
        });
      }
    }
    for (const [key, m] of markers) {
      if (!keep.has(key)) {
        m.marker.remove();
        markers.delete(key);
      }
    }
  }, []);

  // ── create the map once ──
  useEffect(() => {
    if (!KEY || !containerRef.current) return;
    const markers = markersRef.current;
    let map: MLMap | null = null;
    let cancelled = false;
    import("maplibre-gl").then((ml) => {
      if (cancelled || !containerRef.current) return;
      mlRef.current = ml;
      // Copied into public/ by scripts/copy-map-worker.mjs
      ml.setWorkerUrl(`/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      map = new ml.Map({
        container: containerRef.current,
        style: buildMapStyle(KEY),
        center: TAIPEI,
        zoom: 12,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.on("load", () => {
        map!.addSource("places", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
          cluster: true,
          clusterRadius: 56,
          clusterMaxZoom: 14,
        });
        // Invisible layer: makes MapLibre load the source so we can draw our own HTML markers.
        map!.addLayer({
          id: "places-anchor",
          type: "circle",
          source: "places",
          paint: { "circle-radius": 1, "circle-opacity": 0 },
        });
        setMapReady(true);
      });
      map.on("render", updateMarkers);
      map.on("click", () => setSelectedId(null));
    });
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      markers.clear();
    };
  }, [updateMarkers]);

  // ── put the visible places on the map ──
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    // Cluster ids change when data changes, so start the markers fresh.
    markersRef.current.forEach((m) => m.marker.remove());
    markersRef.current.clear();
    (map.getSource("places") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: visible.map((l) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [l.place.lng!, l.place.lat!] },
        properties: {
          logId: l.id,
          area: l.place.area,
          catId: lookup.categoryOfSub.get(l.subcategory_id)?.id ?? null,
        },
      })),
    });
  }, [mapReady, visible, lookup]);

  // ── first view: the place from the link, or fit all places ──
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !loaded || !map || didInitialView.current) return;
    didInitialView.current = true;
    const focus = logs.find(
      (l) => (l.id === focusLogId || l.place.id === focusPlaceId) && hasLocation(l),
    );
    if (focus) {
      setSelectedId(focus.id);
      map.jumpTo({ center: [focus.place.lng!, focus.place.lat!], zoom: 16 });
      map.panBy([0, 90], { duration: 0 });
      return;
    }
    const located = logs.filter(hasLocation);
    if (located.length === 1) {
      map.jumpTo({ center: [located[0].place.lng!, located[0].place.lat!], zoom: 15 });
    } else if (located.length > 1) {
      const lngs = located.map((l) => l.place.lng!);
      const lats = located.map((l) => l.place.lat!);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: { top: 140, bottom: 80, left: 60, right: 80 }, maxZoom: 15, duration: 0 },
      );
    }
  }, [mapReady, loaded, logs, focusPlaceId, focusLogId]);

  // ── highlight the selected pin ──
  useEffect(() => {
    markersRef.current.forEach((m) => {
      if (m.info && m.logId) setPinSelected(m.el, m.info, m.logId === selectedId);
    });
  }, [selectedId]);

  async function toggleSave(placeId: string) {
    const next = !savedIds.has(placeId);
    const copy = new Set(savedIds);
    if (next) copy.add(placeId);
    else copy.delete(placeId);
    setSavedIds(copy);
    try {
      await setSaved(createClient(), placeId, next);
    } catch {
      setSavedIds(savedIds);
    }
  }

  function flyToLog(log: MapLog) {
    setQuery("");
    setSelectedId(log.id);
    mapRef.current?.flyTo({ center: [log.place.lng!, log.place.lat!], zoom: 16, offset: [0, -90] });
  }

  function locateMe() {
    setNotice("");
    if (!window.isSecureContext || !navigator.geolocation) {
      setNotice("定位需要 https 連線(本機請用 localhost)。");
      return;
    }
    // Live location is only used to draw the dot. It is never saved or shared.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const map = mapRef.current;
        const ml = mlRef.current;
        if (!map || !ml) return;
        const ll: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        if (!locationMarkerRef.current) {
          const dot = document.createElement("div");
          dot.setAttribute("aria-label", "你的位置");
          dot.style.cssText =
            "width:18px;height:18px;border-radius:50%;background:#2B4C7E;border:3px solid #fff;box-shadow:0 0 0 6px rgba(43,76,126,.18),0 2px 6px rgba(30,36,51,.25);";
          locationMarkerRef.current = new ml.Marker({ element: dot });
        }
        locationMarkerRef.current.setLngLat(ll).addTo(map);
        map.flyTo({ center: ll, zoom: Math.max(map.getZoom(), 15) });
      },
      (err) =>
        setNotice(err.code === err.PERMISSION_DENIED ? "你沒有允許定位,可以在瀏覽器設定裡開啟。" : "找不到你的位置,請再試一次。"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function confirmPlacement() {
    const map = mapRef.current;
    if (!placing || !map) return;
    const { lng, lat } = map.getCenter();
    const { data, error } = await createClient()
      .from("places")
      .update({ lat, lng })
      .eq("id", placing.place.id)
      .select("id");
    if (error || !data?.length) {
      setNotice(
        error ? "儲存失敗:" + error.message : "無法儲存位置。請先在 Supabase 執行 0002 更新(見 SETUP.md)。",
      );
      return;
    }
    setLogs((all) =>
      all.map((l) => (l.place.id === placing.place.id ? { ...l, place: { ...l.place, lat, lng } } : l)),
    );
    setSelectedId(placing.id);
    setPlacing(null);
  }

  if (!KEY) {
    return (
      <Card className="mt-10 p-6">
        <p className="font-serif text-lg font-bold">還差 MapTiler 金鑰</p>
        <p className="mt-2 text-sm text-muted">請把 NEXT_PUBLIC_MAPTILER_KEY 加進 .env.local(見 SETUP.md)。</p>
      </Card>
    );
  }

  const activeCount = filterCount(filters);
  const filterCategory = categories.find((c) => c.id === filters.categoryId);
  const filterSummary = [
    [filterCategory?.name, filters.subId ? lookup.sub.get(filters.subId)?.name : null]
      .filter(Boolean)
      .join(" › "),
    filters.minScore ? `${filters.minScore.toFixed(1)} 以上` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const searchResults = query.trim()
    ? logs.filter((l) => hasLocation(l) && matches(l, NO_FILTERS, query, lookup)).slice(0, 5)
    : [];

  const selCat = selected ? lookup.categoryOfSub.get(selected.subcategory_id) : undefined;
  const selSub = selected ? lookup.sub.get(selected.subcategory_id) : undefined;

  return (
    <div className="fixed left-1/2 top-0 bottom-[calc(57px+env(safe-area-inset-bottom))] w-full max-w-[430px] -translate-x-1/2 overflow-clip">
      {/* MapLibre's CSS sets position on its own element, so it fills a wrapper instead. */}
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {/* Placing mode: crosshair in the middle of the map */}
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
            {notice && <p className="mt-2 text-sm text-accent">{notice}</p>}
          </Card>
        </>
      ) : (
        <div className="absolute left-3 right-3 top-3 z-20">
          {/* Search + filter button */}
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋你的口袋名單"
              aria-label="搜尋你的口袋名單"
              className="min-h-12 flex-1 rounded-2xl bg-surface px-4 shadow-[0_6px_20px_rgba(30,36,51,0.1)] outline-none"
            />
            <button
              onClick={() => {
                setDrawerKey((k) => k + 1);
                setDrawerOpen(true);
              }}
              aria-label={`篩選${activeCount ? `(已選 ${activeCount} 項)` : ""}`}
              className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-ink text-white shadow-[0_6px_20px_rgba(30,36,51,0.15)]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M4 7h16M7 12h10M10 17h4" />
              </svg>
              {activeCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold">
                  {activeCount}
                </span>
              )}
            </button>
          </div>

          {query.trim() && searchResults.length === 0 && (
            <p className="mt-2 rounded-2xl bg-surface px-4 py-3 text-sm text-muted shadow-[0_6px_20px_rgba(30,36,51,0.1)]">
              你的口袋裡沒有「{query.trim()}」
            </p>
          )}
          {searchResults.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-2xl bg-surface shadow-[0_6px_20px_rgba(30,36,51,0.1)]">
              {searchResults.map((l) => (
                <li key={l.id} className="border-b border-divider last:border-0">
                  <button onClick={() => flyToLog(l)} className="flex min-h-12 w-full items-center justify-between px-4 text-left">
                    <span className="font-medium">{l.place.name}</span>
                    <span className="text-xs text-muted">{l.score.toFixed(1)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {activeCount > 0 && (
            <div className="mt-2 inline-flex items-center gap-3 rounded-full bg-ink py-1 pl-4 pr-1 text-sm text-white">
              {filterSummary}
              <button onClick={() => setFilters(NO_FILTERS)} className="min-h-9 rounded-full bg-white/15 px-3 font-medium">
                清除
              </button>
            </div>
          )}

          {missing.length > 0 && !query && (
            <button
              onClick={() => setMissingOpen(true)}
              className="mt-2 block min-h-9 rounded-full bg-surface px-4 text-sm text-muted shadow-[0_2px_8px_rgba(30,36,51,0.08)]"
            >
              {missing.length} 個地方還沒有位置 · <span className="font-bold text-accent">設定</span>
            </button>
          )}

          {notice && (
            <p className="mt-2 rounded-2xl bg-surface px-4 py-2 text-sm text-accent shadow-[0_2px_8px_rgba(30,36,51,0.08)]">
              {notice}
            </p>
          )}
          {error && <p className="mt-2 rounded-2xl bg-surface px-4 py-2 text-sm text-accent">{error}</p>}
          {loaded && logs.length > 0 && visible.length === 0 && !query && missing.length < logs.length && (
            <p className="mt-2 rounded-2xl bg-surface px-4 py-2 text-sm text-muted">沒有符合篩選的地方。</p>
          )}
        </div>
      )}

      {/* Zoom + locate */}
      <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2">
        <div className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_6px_20px_rgba(30,36,51,0.1)]">
          <button onClick={() => mapRef.current?.zoomIn()} aria-label="放大" className="flex h-11 w-11 items-center justify-center text-xl">
            +
          </button>
          <span className="mx-2 h-px bg-divider" />
          <button onClick={() => mapRef.current?.zoomOut()} aria-label="縮小" className="flex h-11 w-11 items-center justify-center text-xl">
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

      {/* Bottom card for the tapped place */}
      {selected && selCat && selSub && !placing && (
        <Card className="absolute bottom-3 left-3 right-3 z-20 p-5">
          <button
            onClick={() => setSelectedId(null)}
            aria-label="關閉"
            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center text-muted"
          >
            ✕
          </button>
          <p className="pr-10 text-xs font-bold" style={{ color: selCat.color_text }}>
            {[selected.place.area, `${selCat.name} › ${selSub.name}`].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-serif text-xl font-bold">{selected.place.name}</p>
              <p className="text-sm text-muted">
                {selected.ownerName
                  ? `${selected.ownerName} 的${selSub.name}評分`
                  : `你的${selSub.name}第 ${overallRank(
                      selected,
                      logs.filter((l) => !l.ownerName && l.subcategory_id === selected.subcategory_id),
                    )} 名`}
              </p>
            </div>
            <ScoreRing score={selected.score} color={selCat.color_ring} size={52} />
          </div>
          {selected.note && <p className="mt-3 text-sm">「{selected.note}」</p>}
          <div className="mt-4 flex gap-2">
            <a
              href={directionsUrl(selected.place.lat!, selected.place.lng!)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 flex-1 items-center justify-center rounded-full border border-hairline bg-surface text-[15px] font-bold"
            >
              導航
            </a>
            {selected.ownerName ? (
              <button
                onClick={() => toggleSave(selected.place.id)}
                aria-pressed={savedIds.has(selected.place.id)}
                className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-white"
              >
                {savedIds.has(selected.place.id) ? "已存到口袋" : "存到口袋"}
              </button>
            ) : (
              <Link
                href={`/rankings?cat=${selCat.id}&sub=${selSub.id}`}
                className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-white"
              >
                看{selSub.name}排名
              </Link>
            )}
          </div>
        </Card>
      )}

      {/* List of places without a location */}
      {missingOpen && (
        <div className="absolute inset-0 z-30 flex items-end bg-ink/30" onClick={() => setMissingOpen(false)}>
          <Card className="m-3 w-full p-5">
            <div onClick={(e) => e.stopPropagation()}>
              <p className="font-serif text-lg font-bold">選一個地方設定位置</p>
              <ul className="mt-3 max-h-72 overflow-y-auto">
                {missing.map((l) => (
                  <li key={l.id} className="border-b border-divider last:border-0">
                    <button
                      onClick={() => {
                        setMissingOpen(false);
                        setSelectedId(null);
                        setNotice("");
                        setPlacing(l);
                      }}
                      className="flex min-h-12 w-full items-center justify-between text-left"
                    >
                      <span className="font-medium">{l.place.name}</span>
                      <span className="text-xs text-muted">{l.place.area ?? ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>
      )}

      <FilterDrawer
        key={drawerKey}
        open={drawerOpen}
        categories={categories}
        initial={filters}
        countFor={(f) => logs.filter((l) => hasLocation(l) && matches(l, f, query, lookup)).length}
        onApply={(f) => {
          setFilters(f);
          setDrawerOpen(false);
          setSelectedId(null);
        }}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
