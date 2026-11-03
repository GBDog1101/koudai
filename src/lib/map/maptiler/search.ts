// MapTiler geocoding: search places by text, and look up the neighborhood for a point.
import type { CategoryName, LatLng, PlaceResult } from "../types";

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;

interface Feature {
  id: string;
  text: string;
  center: [number, number];
  context?: { id: string; text: string }[];
  properties?: { categories?: string[]; feature_tags?: Record<string, string> };
}

function pick(f: Feature, types: string[]): string | null {
  for (const t of types) {
    const hit = f.context?.find((c) => c.id.startsWith(t + "."));
    if (hit) return hit.text;
  }
  return null;
}

/** Rough category from the result's tags, e.g. ["restaurant"] → 美食. */
function guessCategory(f: Feature): CategoryName | null {
  const tags = (f.properties?.categories ?? []).join(" ");
  if (/cafe|coffee/.test(tags)) return "咖啡廳";
  if (/restaurant|food|bakery|ice_cream|deli/.test(tags)) return "美食";
  if (/books|clothes|gift|shop|second_hand|stationery/.test(tags)) return "商店";
  if (/attraction|museum|viewpoint|park|gallery|theatre/.test(tags)) return "景點";
  return null;
}

export async function searchPlaces(
  query: string,
  near?: LatLng,
  signal?: AbortSignal,
): Promise<PlaceResult[]> {
  if (!KEY || !query.trim()) return [];
  // language=zh (MapTiler rejects zh-Hant). types=poi = shops, restaurants, sights only.
  const proximity = near ? `${near.lng},${near.lat}` : "121.5654,25.033";
  const url =
    `https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json` +
    `?key=${KEY}&country=tw&language=zh&types=poi&limit=8&proximity=${proximity}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const json = (await res.json()) as { features: Feature[] };
  return json.features.map((f) => {
    const district = pick(f, ["joint_municipality", "municipality"]); // e.g. 信義區
    const street = pick(f, ["address"]);
    return {
      providerId: f.id,
      source: "maptiler",
      name: f.text,
      lng: f.center[0],
      lat: f.center[1],
      address: [district, street].filter(Boolean).join(" ") || null,
      area: district ?? pick(f, ["neighbourhood", "place"]),
      city: pick(f, ["region", "county"]),
      categoryName: guessCategory(f),
      hint: (f.properties?.categories ?? []).join(" "),
      phone: f.properties?.feature_tags?.phone ?? null,
      hours: f.properties?.feature_tags?.opening_hours ?? null,
    };
  });
}

/** Neighborhood (district) and city for a point, used when saving a place from the map. */
export async function lookupArea(at: LatLng): Promise<{ area: string | null; city: string | null }> {
  if (!KEY) return { area: null, city: null };
  try {
    const res = await fetch(
      `https://api.maptiler.com/geocoding/${at.lng},${at.lat}.json?key=${KEY}&language=zh&limit=1`,
    );
    if (!res.ok) return { area: null, city: null };
    const json = (await res.json()) as { features: Feature[] };
    const f = json.features[0];
    if (!f) return { area: null, city: null };
    // The result itself can be the district, or the district can be in its context.
    const all = [{ id: f.id, text: f.text }, ...(f.context ?? [])];
    const find = (types: string[]) =>
      types.map((t) => all.find((c) => c.id.startsWith(t + "."))?.text).find(Boolean) ?? null;
    return {
      area: find(["joint_municipality", "municipality", "neighbourhood"]),
      city: find(["region", "county"]),
    };
  } catch {
    return { area: null, city: null };
  }
}
