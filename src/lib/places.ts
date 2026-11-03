// Places in our own database: search by name, and save new ones.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Place } from "./data";

/** A search result. `id` is set when the place is already in our database. */
export type PlaceCandidate = Omit<Place, "id"> & { id?: string };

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
