// Our own map style (SPEC.md section 2, "Map colors"), drawn from MapTiler's vector data.
// Writing it here instead of using a ready-made style means: exact colors, no shop/chain icons,
// no transit clutter.
import type { StyleSpecification } from "maplibre-gl";

const C = {
  ground: "#E8EFE3",
  water: "#CFE3EC",
  park: "#D5E6CB",
  major: "#FFFFFF",
  minor: "#F6F8F3",
  building: "#E0E7DA",
  labelGreen: "#6E8466",
  labelBlue: "#5F7F93",
  halo: "#F5F6F2",
};

const NAME = ["coalesce", ["get", "name:zh-Hant"], ["get", "name"]] as const;
const FONT = ["Noto Sans Regular"];
const MAJOR = ["motorway", "trunk", "primary", "secondary"];
const MINOR = ["tertiary", "minor", "service"];

export function buildMapStyle(key: string): StyleSpecification {
  return {
    version: 8,
    glyphs: `https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=${key}`,
    sources: {
      omt: { type: "vector", url: `https://api.maptiler.com/tiles/v3/tiles.json?key=${key}` },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": C.ground } },
      {
        id: "parks",
        type: "fill",
        source: "omt",
        "source-layer": "park",
        paint: { "fill-color": C.park },
      },
      {
        id: "green",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood", "forest", "farmland"]]],
        paint: { "fill-color": C.park, "fill-opacity": 0.8 },
      },
      {
        id: "green-global",
        type: "fill",
        source: "omt",
        "source-layer": "globallandcover",
        maxzoom: 9,
        filter: ["in", ["get", "class"], ["literal", ["forest", "tree", "grass", "scrub"]]],
        paint: { "fill-color": C.park, "fill-opacity": 0.7 },
      },
      {
        id: "water",
        type: "fill",
        source: "omt",
        "source-layer": "water",
        paint: { "fill-color": C.water },
      },
      {
        id: "rivers",
        type: "line",
        source: "omt",
        "source-layer": "waterway",
        paint: { "line-color": C.water, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 16, 4] },
      },
      {
        id: "buildings",
        type: "fill",
        source: "omt",
        "source-layer": "building",
        minzoom: 15,
        paint: { "fill-color": C.building, "fill-opacity": 0.6 },
      },
      {
        id: "roads-minor",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        minzoom: 12,
        filter: ["in", ["get", "class"], ["literal", MINOR]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.minor,
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 12, 0.5, 18, 10],
        },
      },
      {
        id: "roads-major",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", MAJOR]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.major,
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 0.6, 12, 2, 18, 18],
        },
      },
      {
        id: "water-labels",
        type: "symbol",
        source: "omt",
        "source-layer": "water_name",
        layout: { "text-field": NAME as never, "text-font": FONT, "text-size": 12 },
        paint: { "text-color": C.labelBlue, "text-halo-color": C.halo, "text-halo-width": 1 },
      },
      {
        id: "road-labels",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 14,
        layout: {
          "symbol-placement": "line",
          "text-field": NAME as never,
          "text-font": FONT,
          "text-size": 11,
        },
        paint: { "text-color": C.labelGreen, "text-halo-color": C.halo, "text-halo-width": 1.2 },
      },
      {
        id: "park-labels",
        type: "symbol",
        source: "omt",
        "source-layer": "park",
        minzoom: 14,
        layout: { "text-field": NAME as never, "text-font": FONT, "text-size": 11 },
        paint: { "text-color": C.labelGreen, "text-halo-color": C.halo, "text-halo-width": 1 },
      },
      {
        id: "place-labels",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "suburb", "quarter", "neighbourhood"]]],
        layout: {
          "text-field": NAME as never,
          "text-font": FONT,
          "text-size": ["match", ["get", "class"], "city", 15, "town", 13, 12],
        },
        paint: { "text-color": C.labelBlue, "text-halo-color": C.halo, "text-halo-width": 1.5 },
      },
    ],
  };
}
