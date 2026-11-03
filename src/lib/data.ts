// Shared types and database helpers.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Feeling } from "./ranking";

export interface Category {
  id: number;
  name: string;
  color_ring: string;
  color_text: string;
  sort_order: number;
  subcategories: Subcategory[];
}

export interface Subcategory {
  id: number;
  category_id: number;
  name: string;
  sort_order: number;
}

export interface Place {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
  area: string | null;
  city: string | null;
  source: string;
  source_id: string | null;
}

export interface Log {
  id: string;
  place_id: string;
  subcategory_id: number;
  feeling: Feeling;
  note: string | null;
  rank_position: number;
  score: number;
  visibility: "private" | "friends";
  place: Pick<Place, "name" | "area">;
}

export const FEELING_LABELS: Record<Feeling, string> = {
  like: "喜歡",
  ok: "還可以",
  dislike: "不太行",
};

export async function loadCategories(supabase: SupabaseClient): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*, subcategories(*)")
    .order("sort_order");
  if (error) throw error;
  return (data as Category[]).map((c) => ({
    ...c,
    subcategories: [...c.subcategories].sort((a, b) => a.sort_order - b.sort_order),
  }));
}

/** Postgres returns numeric columns as strings; turn score into a number. */
export function normalizeLog(row: Record<string, unknown>): Log {
  return { ...(row as unknown as Log), score: Number(row.score) };
}

export const LOG_COLUMNS =
  "id, place_id, subcategory_id, feeling, note, rank_position, score, visibility, place:places(name, area)";

/** Random id that also works on http:// (crypto.randomUUID needs https). */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
