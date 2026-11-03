// Data + filtering for the map screen.
import type { SupabaseClient } from "@supabase/supabase-js";
import { latestNote, type Category, type Subcategory } from "./data";
import type { Feeling } from "./ranking";

export interface MapLog {
  id: string;
  subcategory_id: number;
  feeling: Feeling;
  note: string | null;
  rank_position: number;
  score: number;
  visibility: "private" | "friends";
  place: {
    id: string;
    name: string;
    area: string | null;
    lat: number | null;
    lng: number | null;
    source: string;
  };
  /** Set when this is a friend's place (opened from the feed), e.g. "小明". */
  ownerName?: string;
}

const MAP_LOG_COLUMNS =
  "id, subcategory_id, feeling, rank_position, score, visibility, place:places(id, name, area, lat, lng, source), visits(public_note, visited_on, created_at)";

type MapRow = Omit<MapLog, "note"> & { visits?: Parameters<typeof latestNote>[0] };
function toMapLog(row: MapRow): MapLog {
  const { visits, ...rest } = row;
  return { ...rest, score: Number(row.score), note: latestNote(visits) };
}

/** One friend's log, opened from the feed. The database only allows it for mutual friends. */
export async function loadFriendLog(supabase: SupabaseClient, logId: string): Promise<MapLog | null> {
  const { data } = await supabase
    .from("rankings")
    .select(MAP_LOG_COLUMNS + ", user_id")
    .eq("id", logId)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as MapRow & { user_id: string };
  const { data: owner } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", row.user_id)
    .maybeSingle();
  return { ...toMapLog(row), ownerName: owner?.display_name ?? "朋友" };
}

export async function loadMapLogs(supabase: SupabaseClient, userId: string): Promise<MapLog[]> {
  const { data, error } = await supabase
    .from("rankings")
    .select(MAP_LOG_COLUMNS)
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((r) => toMapLog(r as unknown as MapRow));
}

export interface Filters {
  categoryId: number | null;
  subId: number | null;
  minScore: number | null;
}

export const NO_FILTERS: Filters = { categoryId: null, subId: null, minScore: null };

/** How many filters are switched on (for the badge on the filter button). */
export function filterCount(f: Filters): number {
  return (f.categoryId ? 1 : 0) + (f.subId ? 1 : 0) + (f.minScore ? 1 : 0);
}

export interface Lookup {
  categoryOfSub: Map<number, Category>;
  sub: Map<number, Subcategory>;
}

export function buildLookup(categories: Category[]): Lookup {
  const categoryOfSub = new Map<number, Category>();
  const sub = new Map<number, Subcategory>();
  for (const c of categories) {
    for (const s of c.subcategories) {
      categoryOfSub.set(s.id, c);
      sub.set(s.id, s);
    }
  }
  return { categoryOfSub, sub };
}

export function matches(log: MapLog, f: Filters, query: string, lookup: Lookup): boolean {
  if (f.categoryId && lookup.categoryOfSub.get(log.subcategory_id)?.id !== f.categoryId) return false;
  if (f.subId && log.subcategory_id !== f.subId) return false;
  if (f.minScore && log.score < f.minScore) return false;
  const q = query.trim().toLowerCase();
  if (q && !log.place.name.toLowerCase().includes(q)) return false;
  return true;
}

export const hasLocation = (l: MapLog) => l.place.lat !== null && l.place.lng !== null;

/** Opens turn-by-turn directions in Apple Maps on iPhone/iPad, Google Maps elsewhere. */
export function directionsUrl(lat: number, lng: number): string {
  const apple = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
    && "ontouchend" in document;
  return apple
    ? `https://maps.apple.com/?daddr=${lat},${lng}`
    : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
