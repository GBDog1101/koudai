// 清單: custom lists like 「台南兩天一夜」 — optional co-editing with friends, optional share link.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newId } from "./data";

export interface ListSummary {
  id: string;
  owner_id: string;
  title: string;
  visibility: "private" | "friends";
  share_id: string | null;
  created_at: string;
  item_count: number;
  editor_ids: string[];
}

export interface ListItem {
  place_id: string;
  sort_order: number;
  added_by: string | null;
  place: { id: string; name: string; area: string | null; lat: number | null };
}

export interface ListDetail extends ListSummary {
  items: ListItem[];
}

const LIST_COLUMNS = "id, owner_id, title, visibility, share_id, created_at, list_items(count), list_editors(user_id)";

type ListRow = Omit<ListSummary, "item_count" | "editor_ids"> & {
  list_items: { count: number }[];
  list_editors: { user_id: string }[];
};

const toSummary = (r: ListRow): ListSummary => ({
  id: r.id,
  owner_id: r.owner_id,
  title: r.title,
  visibility: r.visibility,
  share_id: r.share_id,
  created_at: r.created_at,
  item_count: r.list_items[0]?.count ?? 0,
  editor_ids: r.list_editors.map((e) => e.user_id),
});

/** Every list you can see: yours, ones you co-edit, and friends' lists they shared with friends. */
export async function loadLists(supabase: SupabaseClient): Promise<ListSummary[]> {
  const { data } = await supabase.from("lists").select(LIST_COLUMNS).order("created_at", { ascending: false });
  return ((data ?? []) as unknown as ListRow[]).map(toSummary);
}

export async function loadList(supabase: SupabaseClient, id: string): Promise<ListDetail | null> {
  const { data } = await supabase
    .from("lists")
    .select(LIST_COLUMNS + ", items:list_items(place_id, sort_order, added_by, place:places(id, name, area, lat))")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as ListRow & { items: ListItem[] };
  return { ...toSummary(row), items: [...row.items].sort((a, b) => a.sort_order - b.sort_order) };
}

export async function createList(supabase: SupabaseClient, title: string) {
  // Make the id here instead of reading it back: the read rule for lists can't see
  // a list in the same step it's created, so insert(...).select() is rejected.
  const id = newId();
  const { error } = await supabase.from("lists").insert({ id, title: title.trim() });
  if (error) throw error;
  return id;
}

export async function updateList(
  supabase: SupabaseClient,
  id: string,
  patch: Partial<Pick<ListSummary, "title" | "visibility" | "share_id">>,
) {
  const { error } = await supabase.from("lists").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteList(supabase: SupabaseClient, id: string) {
  await supabase.from("lists").delete().eq("id", id);
}

export async function addListItem(supabase: SupabaseClient, listId: string, placeId: string, sortOrder: number) {
  const { error } = await supabase
    .from("list_items")
    .insert({ list_id: listId, place_id: placeId, sort_order: sortOrder });
  if (error && error.code !== "23505") throw error; // already in the list is fine
}

export async function removeListItem(supabase: SupabaseClient, listId: string, placeId: string) {
  await supabase.from("list_items").delete().eq("list_id", listId).eq("place_id", placeId);
}

/** Save a new order: position i gets sort_order i (only rows that changed are written). */
export async function reorderList(supabase: SupabaseClient, listId: string, ordered: ListItem[]) {
  await Promise.all(
    ordered.map((item, i) =>
      item.sort_order === i
        ? null
        : supabase.from("list_items").update({ sort_order: i }).eq("list_id", listId).eq("place_id", item.place_id),
    ),
  );
}

export async function setEditor(supabase: SupabaseClient, listId: string, userId: string, on: boolean) {
  const { error } = on
    ? await supabase.from("list_editors").insert({ list_id: listId, user_id: userId })
    : await supabase.from("list_editors").delete().eq("list_id", listId).eq("user_id", userId);
  if (error && error.code !== "23505") throw error;
}

export const newShareId = newId;
