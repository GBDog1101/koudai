// MapTiler + MapLibre implementation of the map (see ../types.ts).
// Everything MapLibre-specific lives in this folder.
import type { GeoJSONSource, Map as MLMap, Marker } from "maplibre-gl";
import type {
  CreateMap,
  LatLng,
  MapController,
  MapPin,
  MapPoi,
  PoiFilter,
} from "../types";
import {
  createClusterElement,
  createPinElement,
  fillCluster,
  iconPaths,
  mostCommon,
  setPinSelected,
  type PinInfo,
} from "./markers";
import { CHAIN_NAMES, categoryExpression, categoryFor } from "./poi";
import { buildMapStyle } from "./style";

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? "";
const POI_LAYER = "poi-places";
const POI_MIN_ZOOM = 15;
const NAME = ["coalesce", ["get", "name:zh-Hant"], ["get", "name"]];

type MarkerEntry = { marker: Marker; el: HTMLElement; info?: PinInfo; pinId?: string };

/** Draw a small white dot with a category-colored ring and icon, for points of interest. */
function poiImage(ring: string, text: string, paths: string[]) {
  const scale = 2; // sharp on phone screens
  const size = 22 * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1.5 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.lineWidth = 1.5 * scale;
  ctx.strokeStyle = ring;
  ctx.stroke();
  ctx.save();
  const iconSize = 13 * scale;
  ctx.translate((size - iconSize) / 2, (size - iconSize) / 2);
  ctx.scale(iconSize / 24, iconSize / 24);
  ctx.strokeStyle = text;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const d of paths) ctx.stroke(new Path2D(d));
  ctx.restore();
  return { image: ctx.getImageData(0, 0, size, size), pixelRatio: scale };
}

function distanceMeters(a: LatLng, b: LatLng) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
}

export const createMap: CreateMap = async (container, options, events) => {
  const ml = await import("maplibre-gl");
  // MapLibre's helper file, copied into public/ by scripts/copy-map-worker.mjs
  ml.setWorkerUrl(`/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);

  const map: MLMap = new ml.Map({
    container,
    style: buildMapStyle(KEY),
    center: [options.center.lng, options.center.lat],
    zoom: options.zoom,
    attributionControl: { compact: true },
  });

  let pins: MapPin[] = [];
  let selectedPinId: string | null = null;
  let poiFilter: PoiFilter = { visible: true, categoryName: null, hideNames: [] };
  const markers = new Map<string, MarkerEntry>();
  let locationMarker: Marker | null = null;
  let suppressClickUntil = 0;

  await new Promise<void>((resolve) => map.on("load", () => resolve()));

  // ── points of interest from the map data ──
  for (const [name, c] of Object.entries(options.categoryColors)) {
    const { image, pixelRatio } = poiImage(c.ring, c.text, iconPaths(name));
    map.addImage(`poi-${name}`, image, { pixelRatio });
  }
  const category = categoryExpression();

  function poiFilterExpression() {
    const conditions: unknown[] = [
      ["!=", category, ""],
      ["has", "name"],
      // Hide chains: name contains any listed chain name
      ["!", ["any", ...CHAIN_NAMES.map((c) => [">=", ["index-of", c, NAME], 0])]],
    ];
    if (poiFilter.categoryName) conditions.push(["==", category, poiFilter.categoryName]);
    if (poiFilter.hideNames.length) {
      conditions.push(["!", ["in", NAME, ["literal", poiFilter.hideNames]]]);
    }
    return ["all", ...conditions];
  }

  const textColors = Object.entries(options.categoryColors).flatMap(([n, c]) => [n, c.text]);
  map.addLayer({
    id: POI_LAYER,
    type: "symbol",
    source: "omt",
    "source-layer": "poi",
    minzoom: POI_MIN_ZOOM,
    filter: poiFilterExpression() as never,
    layout: {
      "icon-image": ["concat", "poi-", category] as never,
      "icon-size": 1,
      "text-field": NAME as never,
      "text-font": ["Noto Sans Regular"],
      "text-size": 11,
      "text-anchor": "left",
      "text-offset": [1.1, 0],
      "text-max-width": 8,
      "text-optional": true,
      "symbol-sort-key": ["get", "rank"] as never,
    },
    paint: {
      "text-color": ["match", category, ...textColors, "#5C6270"] as never,
      "text-halo-color": "#F5F6F2",
      "text-halo-width": 1.4,
    },
  });

  // The tapped not-yet-logged place: ink-filled dot (SPEC v2 "selected = ink-filled 20px dot").
  map.addSource("poi-selected", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: "poi-selected",
    type: "circle",
    source: "poi-selected",
    paint: {
      "circle-radius": 10,
      "circle-color": "#1E2433",
      "circle-stroke-color": "#fff",
      "circle-stroke-width": 2.5,
    },
  });

  function toPoi(f: { id?: string | number; properties: Record<string, unknown>; geometry: GeoJSON.Geometry }): MapPoi | null {
    const p = f.properties;
    const cat = categoryFor(String(p.class), String(p.subclass));
    const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
    const name = String(p["name:zh-Hant"] ?? p.name ?? "");
    if (!name || f.id === undefined) return null;
    return { providerId: String(f.id), source: "maptiler-poi", name, lat, lng, categoryName: cat };
  }

  map.on("mouseenter", POI_LAYER, () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", POI_LAYER, () => (map.getCanvas().style.cursor = ""));

  map.on("click", (e) => {
    if (Date.now() < suppressClickUntil) return;
    const hit = map.queryRenderedFeatures(
      [
        [e.point.x - 12, e.point.y - 12],
        [e.point.x + 12, e.point.y + 12],
      ],
      { layers: [POI_LAYER] },
    )[0];
    const poi = hit && toPoi(hit as never);
    if (poi) events.poiTap(poi);
    else events.backgroundTap();
  });

  // ── long-press (touch) / right-click (mouse) to add a custom place ──
  let pressTimer: ReturnType<typeof setTimeout> | null = null;
  let pressStart: { x: number; y: number } | null = null;
  const cancelPress = () => {
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = null;
  };
  map.on("touchstart", (e) => {
    if (e.originalEvent.touches.length !== 1) return cancelPress();
    pressStart = { x: e.point.x, y: e.point.y };
    const ll = e.lngLat;
    cancelPress();
    pressTimer = setTimeout(() => {
      suppressClickUntil = Date.now() + 600;
      events.longPress({ lat: ll.lat, lng: ll.lng });
    }, 550);
  });
  map.on("touchmove", (e) => {
    if (pressStart && Math.hypot(e.point.x - pressStart.x, e.point.y - pressStart.y) > 10) cancelPress();
  });
  map.on("touchend", cancelPress);
  map.on("touchcancel", cancelPress);
  map.on("movestart", cancelPress);
  map.on("contextmenu", (e) => events.longPress({ lat: e.lngLat.lat, lng: e.lngLat.lng }));

  // ── logged places: score badges + neighborhood clusters ──
  map.addSource("pins", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
    cluster: true,
    clusterRadius: 56,
    clusterMaxZoom: 14,
  });
  // Invisible layer: makes MapLibre load the source so we can draw our own HTML markers.
  map.addLayer({
    id: "pins-anchor",
    type: "circle",
    source: "pins",
    paint: { "circle-radius": 1, "circle-opacity": 0 },
  });

  function updateMarkers() {
    if (!map.getSource("pins") || !map.isSourceLoaded("pins")) return;
    const source = map.getSource("pins") as GeoJSONSource;
    const keep = new Set<string>();

    for (const f of map.querySourceFeatures("pins")) {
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
            const ring = mostCommon(leaves.map((l) => l.properties?.ring as string)) ?? "#5C6270";
            fillCluster(el, ring, area);
          })
          .catch(() => {});
        markers.set(key, { el, marker: new ml.Marker({ element: el }).setLngLat(coords).addTo(map) });
      } else {
        const pinId = p.pinId as string;
        const key = `p${pinId}`;
        if (keep.has(key)) continue;
        keep.add(key);
        if (markers.has(key)) continue;
        const pin = pins.find((x) => x.id === pinId);
        if (!pin) continue;
        const info: PinInfo = {
          name: pin.name,
          badge: pin.badge,
          categoryName: pin.categoryName,
          ring: pin.ring,
          text: pin.text,
        };
        const el = createPinElement(info, () => events.pinTap(pinId));
        setPinSelected(el, info, selectedPinId === pinId);
        markers.set(key, {
          el,
          info,
          pinId,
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
  }
  map.on("render", updateMarkers);

  function waitIdle() {
    return new Promise<void>((resolve) => {
      if (map.loaded() && !map.isMoving()) {
        // still give tiles a moment to settle after a jump
        map.once("idle", () => resolve());
        map.triggerRepaint();
      } else map.once("idle", () => resolve());
    });
  }

  const controller: MapController = {
    setPins(next) {
      pins = next;
      // Cluster ids change when data changes, so start the markers fresh.
      markers.forEach((m) => m.marker.remove());
      markers.clear();
      (map.getSource("pins") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: next.map((pin) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [pin.lng, pin.lat] },
          properties: { pinId: pin.id, area: pin.area, ring: pin.ring },
        })),
      });
    },
    setSelectedPin(id) {
      selectedPinId = id;
      markers.forEach((m) => {
        if (m.info && m.pinId) setPinSelected(m.el, m.info, m.pinId === id);
      });
    },
    setSelectedPoi(at) {
      (map.getSource("poi-selected") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: at
          ? [{ type: "Feature", geometry: { type: "Point", coordinates: [at.lng, at.lat] }, properties: {} }]
          : [],
      });
    },
    setPoiFilter(filter) {
      poiFilter = filter;
      map.setLayoutProperty(POI_LAYER, "visibility", filter.visible ? "visible" : "none");
      map.setFilter(POI_LAYER, poiFilterExpression() as never);
    },
    flyTo(at, opts = {}) {
      const camera = {
        center: [at.lng, at.lat] as [number, number],
        zoom: opts.zoom ?? Math.max(map.getZoom(), 16),
        offset: [0, opts.offsetY ?? 0] as [number, number],
      };
      if (opts.instant) map.jumpTo(camera);
      else map.flyTo(camera);
    },
    fitTo(points) {
      if (points.length === 1) {
        map.jumpTo({ center: [points[0].lng, points[0].lat], zoom: 15 });
      } else if (points.length > 1) {
        const lngs = points.map((p) => p.lng);
        const lats = points.map((p) => p.lat);
        map.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { padding: { top: 170, bottom: 100, left: 60, right: 80 }, maxZoom: 15, duration: 0 },
        );
      }
    },
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    getCenter() {
      const c = map.getCenter();
      return { lat: c.lat, lng: c.lng };
    },
    showUserLocation(at) {
      if (!locationMarker) {
        const dot = document.createElement("div");
        dot.setAttribute("aria-label", "你的位置");
        dot.style.cssText =
          "width:18px;height:18px;border-radius:50%;background:#2B4C7E;border:3px solid #fff;box-shadow:0 0 0 6px rgba(43,76,126,.18),0 2px 6px rgba(30,36,51,.25);";
        locationMarker = new ml.Marker({ element: dot });
      }
      locationMarker.setLngLat([at.lng, at.lat]).addTo(map);
    },
    async nearbyPois(near, limit) {
      // Points of interest only exist in the data when zoomed in, so move there first.
      if (map.getZoom() < 16.5 || distanceMeters(controller.getCenter(), near) > 300) {
        map.jumpTo({ center: [near.lng, near.lat], zoom: 17 });
      }
      await waitIdle();
      const seen = new Set<string>();
      const out: (MapPoi & { d: number })[] = [];
      for (const f of map.querySourceFeatures("omt", {
        sourceLayer: "poi",
        filter: poiFilterExpression() as never,
      })) {
        const poi = toPoi(f as never);
        if (!poi || seen.has(poi.providerId)) continue;
        seen.add(poi.providerId);
        out.push({ ...poi, d: distanceMeters(near, poi) });
      }
      return out.sort((a, b) => a.d - b.d).slice(0, limit);
    },
    destroy() {
      markers.forEach((m) => m.marker.remove());
      markers.clear();
      map.remove();
    },
  };
  return controller;
};
