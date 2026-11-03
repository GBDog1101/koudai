// Following and friends. A "friend" = you follow each other (mutual).
import type { SupabaseClient } from "@supabase/supabase-js";

export interface Profile {
  id: string;
  display_name: string;
  handle: string;
}

export interface FriendGraph {
  friends: Profile[]; // follow each other
  waiting: Profile[]; // you follow them, they haven't followed back
  requests: Profile[]; // they follow you, you haven't followed back
  following: Set<string>;
}

export async function loadFriendGraph(supabase: SupabaseClient, me: string): Promise<FriendGraph> {
  const { data: rows, error } = await supabase
    .from("follows")
    .select("follower_id, following_id")
    .or(`follower_id.eq.${me},following_id.eq.${me}`);
  if (error) throw error;

  const following = new Set(rows.filter((r) => r.follower_id === me).map((r) => r.following_id));
  const followers = new Set(rows.filter((r) => r.following_id === me).map((r) => r.follower_id));
  const ids = [...new Set([...following, ...followers])];

  const profiles = ids.length ? await loadProfiles(supabase, ids) : new Map<string, Profile>();
  const pick = (test: (id: string) => boolean) =>
    ids.filter(test).map((id) => profiles.get(id)).filter((p): p is Profile => Boolean(p));

  return {
    friends: pick((id) => following.has(id) && followers.has(id)),
    waiting: pick((id) => following.has(id) && !followers.has(id)),
    requests: pick((id) => !following.has(id) && followers.has(id)),
    following,
  };
}

export async function loadProfiles(supabase: SupabaseClient, ids: string[]) {
  const { data } = await supabase.from("profiles").select("id, display_name, handle").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id, p as Profile]));
}

export async function findByHandle(supabase: SupabaseClient, handle: string) {
  const clean = handle.trim().replace(/^@/, "").toLowerCase();
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, handle")
    .eq("handle", clean)
    .maybeSingle();
  return data as Profile | null;
}

export async function follow(supabase: SupabaseClient, me: string, them: string) {
  const { error } = await supabase.from("follows").insert({ follower_id: me, following_id: them });
  // 23505 = already following; that's fine.
  if (error && error.code !== "23505") throw error;
}

export async function unfollow(supabase: SupabaseClient, me: string, them: string) {
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", me)
    .eq("following_id", them);
  if (error) throw error;
}

/** "3 小時前" style time. */
export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "剛剛";
  if (s < 3600) return `${Math.floor(s / 60)} 分鐘前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小時前`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} 天前`;
  return new Date(iso).toLocaleDateString("zh-TW");
}
