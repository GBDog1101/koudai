// Shared types and database helpers.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tier } from "./ranking";

export interface Category {
  id: number;
  name: string;
  color_ring: string;
  color_text: string;
  /** Light background for photo placeholders (added in v2 Phase 3). */
  color_tint?: string | null;
  sort_order: number;
  subcategories: Subcategory[];
}

export interface Subcategory {
  id: number;
  category_id: number;
  name: string;
  sort_order: number;
  /** Set when a person added it (not one of the built-in 細項). */
  created_by?: string | null;
}

/** Tidy a typed 細項 name: trim, single spaces, 面 → 麵, 臺 → 台. */
export function cleanSubName(text: string): string {
  return text.trim().replace(/\s+/g, " ").replace(/面/g, "麵").replace(/臺/g, "台");
}

/** Add a 細項 (or return the existing one if someone already added the same name). */
export async function createSubcategory(
  supabase: SupabaseClient,
  categoryId: number,
  name: string,
): Promise<Subcategory> {
  const clean = cleanSubName(name).slice(0, 12);
  const { data: me } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("subcategories")
    .insert({ category_id: categoryId, name: clean, sort_order: 500, created_by: me.user?.id })
    .select()
    .single();
  if (!error) return data as Subcategory;
  if (error.code === "23505") {
    const { data: existing } = await supabase
      .from("subcategories")
      .select()
      .eq("category_id", categoryId)
      .eq("name", clean)
      .maybeSingle();
    if (existing) return existing as Subcategory;
  }
  throw error;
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

/** One row per user + place (SPEC v2 `rankings`). `note` = the latest visit's public note. */
export interface Ranking {
  id: string;
  place_id: string;
  subcategory_id: number;
  tier: Tier;
  note: string | null;
  rank_position: number;
  score: number;
  visibility: "private" | "friends";
  /** Date of the most recent visit (YYYY-MM-DD). */
  last_visited: string | null;
  place: Pick<Place, "name" | "area" | "lat">;
}

interface VisitNote {
  public_note: string | null;
  visited_on: string;
  created_at: string;
}

/** Newest visit's public note, if any. */
export function latestNote(visits: VisitNote[] | null | undefined): string | null {
  const withNote = (visits ?? []).filter((v) => v.public_note);
  withNote.sort(
    (a, b) => b.visited_on.localeCompare(a.visited_on) || b.created_at.localeCompare(a.created_at),
  );
  return withNote[0]?.public_note ?? null;
}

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

/** Postgres returns numeric columns as strings; turn score into a number, pick the latest note. */
export function normalizeRanking(row: Record<string, unknown>): Ranking {
  const { visits, ...rest } = row as { visits?: VisitNote[] };
  const last = (visits ?? []).map((v) => v.visited_on).sort().at(-1) ?? null;
  return {
    ...(rest as unknown as Ranking),
    score: Number(row.score),
    note: latestNote(visits),
    last_visited: last,
  };
}

export const RANKING_COLUMNS =
  "id, place_id, subcategory_id, tier, rank_position, score, visibility, place:places(name, area, lat), visits(public_note, visited_on, created_at)";

/** Random id that also works on http:// (crypto.randomUUID needs https). */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
