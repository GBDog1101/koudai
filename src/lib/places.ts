// Place search: places already in our database + MapTiler geocoding (if a key is set).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Place } from "./data";

/** A search result. `id` is set when the place is already in our database. */
export type PlaceCandidate = Omit<Place, "id"> & { id?: string };

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
export const hasMapTiler = Boolean(MAPTILER_KEY);

export async function searchOurPlaces(
  supabase: SupabaseClient,
  query: string,
): Promise<PlaceCandidate[]> {
  const safe = query.replace(/[\\%_]/g, (c) => "\\" + c);
  const { data } = await supabase
    .from("places")
    .select("id, name, lat, lng, address, area, city, source, source_id")
    .ilike("name", `%${safe}%`)
    .limit(5);
  return (data ?? []) as PlaceCandidate[];
}

interface MapTilerFeature {
  id: string;
  text: string;
  place_name: string;
  center: [number, number];
  context?: { id: string; text: string }[];
}

function pickContext(f: MapTilerFeature, types: string[]): string | null {
  for (const t of types) {
    const hit = f.context?.find((c) => c.id.startsWith(t + "."));
    if (hit) return hit.text;
  }
  return null;
}

export async function searchMapTiler(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceCandidate[]> {
  if (!MAPTILER_KEY) return [];
  // language=zh (MapTiler rejects zh-Hant). types=poi = shops, restaurants, sights only.
  // proximity = nudge results toward central Taipei; Phase 2 can use the user's location.
  const url =
    `https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json` +
    `?key=${MAPTILER_KEY}&country=tw&language=zh&types=poi&limit=6&proximity=121.5654,25.033`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const json = (await res.json()) as { features: MapTilerFeature[] };
  return json.features.map((f) => {
    const district = pickContext(f, ["joint_municipality", "municipality"]); // e.g. 信義區
    const street = pickContext(f, ["address"]); // e.g. 信義路五段
    return {
      name: f.text,
      lng: f.center[0],
      lat: f.center[1],
      address: [district, street].filter(Boolean).join(" ") || null,
      area: district ?? pickContext(f, ["neighbourhood", "place"]),
      city: pickContext(f, ["region", "county"]), // e.g. 臺北市
      source: "maptiler",
      source_id: f.id,
    };
  });
}

/** Make sure the chosen place is saved in our database; returns its id. */
export async function ensurePlace(
  supabase: SupabaseClient,
  c: PlaceCandidate,
): Promise<string> {
  if (c.id) return c.id;
  if (c.source_id) {
    const { data: existing } = await supabase
      .from("places")
      .select("id")
      .eq("source", c.source)
      .eq("source_id", c.source_id)
      .maybeSingle();
    if (existing) return existing.id;
  }
  const { data, error } = await supabase
    .from("places")
    .insert({
      name: c.name,
      lat: c.lat,
      lng: c.lng,
      address: c.address,
      area: c.area || null,
      city: c.city,
      source: c.source,
      source_id: c.source_id,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}
