// 存到口袋: bookmark a friend's place to try later.
import type { SupabaseClient } from "@supabase/supabase-js";

export async function loadSavedPlaceIds(supabase: SupabaseClient): Promise<Set<string>> {
  const { data } = await supabase.from("want_to_go").select("place_id");
  return new Set((data ?? []).map((r) => r.place_id));
}

export async function setSaved(supabase: SupabaseClient, placeId: string, saved: boolean) {
  const { error } = saved
    ? await supabase.from("want_to_go").insert({ place_id: placeId })
    : await supabase.from("want_to_go").delete().eq("place_id", placeId);
  if (error && error.code !== "23505") throw error;
}
