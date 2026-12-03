// Visit details (SPEC v2 Phase 3): labels, attributes, price, dishes, companions, notes, photos.
import type { SupabaseClient } from "@supabase/supabase-js";

export const PRICE_BANDS = [
  { id: "under_200", label: "NT$200 內" },
  { id: "200_500", label: "200–500" },
  { id: "500_1000", label: "500–1000" },
  { id: "over_1000", label: "1000 以上" },
] as const;
export type PriceBand = (typeof PRICE_BANDS)[number]["id"];
export const priceLabel = (id: string | null) => PRICE_BANDS.find((p) => p.id === id)?.label ?? null;

export interface Label {
  id: number;
  name: string;
  sort_order: number;
  /** false = hidden from pickers (old visits still show it). Missing before 0013 → treat as active. */
  active?: boolean;
}
export interface Attribute extends Label {
  category_id: number;
}

export async function loadReference(supabase: SupabaseClient) {
  const [{ data: labels }, { data: attributes }] = await Promise.all([
    supabase.from("labels").select("*").order("sort_order"),
    supabase.from("attributes").select("*").order("sort_order"),
  ]);
  return { labels: (labels ?? []) as Label[], attributes: (attributes ?? []) as Attribute[] };
}

/** Tags to offer in a picker: active ones, plus any hidden one this visit already has (so it can be removed). */
export function pickable<T extends Label>(all: T[], selected: number[] = []): T[] {
  return all.filter((t) => t.active !== false || selected.includes(t.id));
}

export interface VisitPhoto {
  id: string;
  storage_path: string;
  sort_order: number;
}

export interface Visit {
  id: string;
  user_id: string;
  ranking_id: string;
  place_id: string;
  visited_on: string;
  price_band: string | null;
  public_note: string | null;
  /** Only ever filled in for your own visits — the database never sends anyone else's. */
  private_note: string | null;
  label_ids: number[];
  attribute_ids: number[];
  /** 必點 */
  dishes: string[];
  /** 避雷 */
  skips: string[];
  companion_ids: string[];
  photos: VisitPhoto[];
  created_at: string;
}

export type DishKind = "must" | "skip";

const VISIT_COLUMNS =
  "id, user_id, ranking_id, place_id, visited_on, price_band, public_note, created_at," +
  " visit_private_notes(body), visit_labels(label_id), visit_attributes(attribute_id)," +
  " visit_dishes(dish_name, kind), visit_companions(companion_user_id), visit_photos(id, storage_path, sort_order)";

type Row = Omit<Visit, "private_note" | "label_ids" | "attribute_ids" | "dishes" | "skips" | "companion_ids" | "photos"> & {
  visit_private_notes: { body: string } | { body: string }[] | null;
  visit_labels: { label_id: number }[];
  visit_attributes: { attribute_id: number }[];
  visit_dishes: { dish_name: string; kind: DishKind }[];
  visit_companions: { companion_user_id: string }[];
  visit_photos: VisitPhoto[];
};

function toVisit(r: Row): Visit {
  const note = Array.isArray(r.visit_private_notes) ? r.visit_private_notes[0] : r.visit_private_notes;
  return {
    id: r.id,
    user_id: r.user_id,
    ranking_id: r.ranking_id,
    place_id: r.place_id,
    visited_on: r.visited_on,
    price_band: r.price_band,
    public_note: r.public_note,
    created_at: r.created_at,
    private_note: note?.body ?? null,
    label_ids: r.visit_labels.map((x) => x.label_id),
    attribute_ids: r.visit_attributes.map((x) => x.attribute_id),
    dishes: r.visit_dishes.filter((x) => x.kind !== "skip").map((x) => x.dish_name),
    skips: r.visit_dishes.filter((x) => x.kind === "skip").map((x) => x.dish_name),
    companion_ids: r.visit_companions.map((x) => x.companion_user_id),
    photos: [...r.visit_photos].sort((a, b) => a.sort_order - b.sort_order),
  };
}

/** Every visit to this place you're allowed to see (yours + mutual friends' shared ones), newest first. */
export async function loadVisitsForPlace(supabase: SupabaseClient, placeId: string): Promise<Visit[]> {
  const { data, error } = await supabase
    .from("visits")
    .select(VISIT_COLUMNS)
    .eq("place_id", placeId)
    .order("visited_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map(toVisit);
}

export async function loadVisit(supabase: SupabaseClient, visitId: string): Promise<Visit | null> {
  const { data } = await supabase.from("visits").select(VISIT_COLUMNS).eq("id", visitId).maybeSingle();
  return data ? toVisit(data as unknown as Row) : null;
}

export interface DetailsDraft {
  visited_on: string;
  price_band: string | null;
  public_note: string;
  private_note: string;
  label_ids: number[];
  attribute_ids: number[];
  dishes: string[];
  skips: string[];
  companion_ids: string[];
}

export function draftFrom(v: Visit): DetailsDraft {
  return {
    visited_on: v.visited_on,
    price_band: v.price_band,
    public_note: v.public_note ?? "",
    private_note: v.private_note ?? "",
    label_ids: v.label_ids,
    attribute_ids: v.attribute_ids,
    dishes: v.dishes,
    skips: v.skips,
    companion_ids: v.companion_ids,
  };
}

/** Write the draft over the visit's current details (only what changed). */
export async function saveDetails(supabase: SupabaseClient, before: Visit, d: DetailsDraft) {
  const id = before.id;
  const check = (r: { error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message);
  };

  check(
    await supabase
      .from("visits")
      .update({ visited_on: d.visited_on, price_band: d.price_band, public_note: d.public_note.trim() || null })
      .eq("id", id),
  );

  const privateNote = d.private_note.trim();
  if (privateNote) {
    check(await supabase.from("visit_private_notes").upsert({ visit_id: id, body: privateNote }));
  } else if (before.private_note) {
    check(await supabase.from("visit_private_notes").delete().eq("visit_id", id));
  }

  async function sync<T extends string | number>(table: string, column: string, was: T[], now: T[]) {
    const removed = was.filter((x) => !now.includes(x));
    const added = now.filter((x) => !was.includes(x));
    if (removed.length) check(await supabase.from(table).delete().eq("visit_id", id).in(column, removed));
    if (added.length) check(await supabase.from(table).insert(added.map((x) => ({ visit_id: id, [column]: x }))));
  }
  // 必點 and 避雷 share one table (a name can only be one of them per visit). Remove first, then add,
  // so moving a name from 必點 to 避雷 works.
  async function syncDishes(was: Visit, now: DetailsDraft) {
    const key = (kind: DishKind, name: string) => `${kind}\u0000${name}`;
    const before = new Set([...was.dishes.map((n) => key("must", n)), ...was.skips.map((n) => key("skip", n))]);
    const after = new Map<string, { dish_name: string; kind: DishKind }>();
    for (const n of now.dishes) after.set(key("must", n), { dish_name: n, kind: "must" });
    for (const n of now.skips) after.set(key("skip", n), { dish_name: n, kind: "skip" });
    const removed = [...before].filter((k) => !after.has(k)).map((k) => k.split("\u0000")[1]);
    const added = [...after.entries()].filter(([k]) => !before.has(k)).map(([, row]) => ({ visit_id: id, ...row }));
    if (removed.length) check(await supabase.from("visit_dishes").delete().eq("visit_id", id).in("dish_name", removed));
    if (added.length) check(await supabase.from("visit_dishes").insert(added));
  }

  await sync("visit_labels", "label_id", before.label_ids, d.label_ids);
  await sync("visit_attributes", "attribute_id", before.attribute_ids, d.attribute_ids);
  await syncDishes(before, d);
  await sync("visit_companions", "companion_user_id", before.companion_ids, d.companion_ids);
}

export interface PlaceSummary {
  attributes: { id: number; name: string; users: number }[];
  labels: { id: number; name: string; users: number }[];
  /** 大家必點 */
  dishes: { name: string; users: number }[];
  /** 避雷 (only once ≥ 2 people said it, or the place has one logger) */
  skips?: { name: string; users: number }[];
  price_band: string | null;
}

/** Counts from everyone's visits (no names or notes), for the place card. */
export async function loadPlaceSummary(supabase: SupabaseClient, placeId: string): Promise<PlaceSummary> {
  const { data } = await supabase.rpc("place_summary", { p_place: placeId });
  return (data as PlaceSummary) ?? { attributes: [], labels: [], dishes: [], skips: [], price_band: null };
}

export interface PlaceFacts {
  place_id: string;
  attribute_ids: number[];
  label_ids: number[];
  price_band: string | null;
}

export async function loadPlaceFacts(supabase: SupabaseClient, placeIds: string[]) {
  if (placeIds.length === 0) return new Map<string, PlaceFacts>();
  const { data } = await supabase.rpc("place_facts", { p_places: placeIds });
  return new Map(((data ?? []) as PlaceFacts[]).map((f) => [f.place_id, f]));
}
