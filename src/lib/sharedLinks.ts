// Data behind the public links /share/[id] (a ranking) and /l/[id] (a 清單).
// Used by the pages and by their link-preview pictures, so both show exactly the same places.
import { createClient } from "@supabase/supabase-js";

function anonClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

// ── /share/[id]: a ranking ──

export interface RankingRow {
  owner_name: string;
  category_name: string;
  subcategory_name: string;
  color_ring: string;
  color_text: string;
  place_name: string;
  area: string | null;
  score: number;
  rank_position: number;
  note: string | null;
}

/** The database function get_shared_list only returns the one list this link covers. */
export async function loadRanking(id: string): Promise<RankingRow[] | null> {
  if (!isId(id)) return null;
  const { data, error } = await anonClient().rpc("get_shared_list", { p_id: id });
  if (error) return null;
  return (data as RankingRow[]).map((r) => ({ ...r, score: Number(r.score) }));
}

/** Owner's name if this link exists (it may have no 朋友可見 places yet), else null. */
export async function linkOwner(id: string): Promise<string | null> {
  if (!isId(id)) return null;
  const { data } = await anonClient().rpc("shared_list_owner", { p_id: id });
  return typeof data === "string" ? data : null;
}

export function rankingTitle(rows: RankingRow[], single: boolean) {
  const first = rows[0];
  const sameSub = rows.every((r) => r.subcategory_name === first.subcategory_name);
  const sameCat = rows.every((r) => r.category_name === first.category_name);
  const what = single && sameSub ? first.subcategory_name : sameCat ? first.category_name : "口袋名單";
  return `${first.owner_name} 的${what}排名`;
}

/** Ties share a number: 1, 2, 2, 4 */
export function rankOf(r: RankingRow, rows: RankingRow[], singleSub: boolean) {
  return singleSub ? r.rank_position : 1 + rows.filter((o) => o.score > r.score).length;
}

// ── /l/[id]: a 清單 ──

export interface PublicListRow {
  title: string;
  owner_name: string;
  place_name: string | null;
  area: string | null;
  category_name: string | null;
  color_ring: string | null;
  owner_score: number | null;
  sort_order: number | null;
}

export async function loadPublicList(id: string): Promise<PublicListRow[] | null> {
  if (!isId(id)) return null;
  const { data, error } = await anonClient().rpc("get_public_list", { p_share: id });
  if (error || !data?.length) return null;
  return data as PublicListRow[];
}
