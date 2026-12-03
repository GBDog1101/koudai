// 我的 → 你的資料: download everything you made, or delete your account.
// Both run in the browser with the person's own login, so the database rules (RLS)
// only ever let them read or delete their own things.
import type { SupabaseClient } from "@supabase/supabase-js";
import { PHOTO_BUCKET } from "./photos";

const PHOTO_LINK_SECONDS = 7 * 24 * 60 * 60; // photo links in the download work for 7 days

type Section = { name: string; run: () => PromiseLike<{ data: unknown; error: { message: string } | null }> };

/** Everything this person created, as one object (each section is fetched separately so one failure doesn't stop the rest). */
export async function collectMyData(supabase: SupabaseClient, userId: string) {
  const sections: Section[] = [
    { name: "profile", run: () => supabase.from("profiles").select("*").eq("id", userId).maybeSingle() },
    {
      name: "rankings",
      run: () =>
        supabase
          .from("rankings")
          .select("*, place:places(name, area, address, city), subcategory:subcategories(name, category:categories(name))")
          .eq("user_id", userId),
    },
    {
      name: "visits",
      run: () =>
        supabase
          .from("visits")
          .select(
            "*, place:places(name, area), private_note:visit_private_notes(body), dishes:visit_dishes(dish_name, kind)," +
              " labels:visit_labels(label:labels(name)), attributes:visit_attributes(attribute:attributes(name))," +
              " companions:visit_companions(companion_user_id, confirmed), photos:visit_photos(storage_path, sort_order)",
          )
          .eq("user_id", userId),
    },
    {
      name: "lists",
      run: () =>
        supabase.from("lists").select("*, items:list_items(*, place:places(name, area))").eq("owner_id", userId),
    },
    { name: "lists_you_edit", run: () => supabase.from("list_editors").select("list:lists(title)").eq("user_id", userId) },
    { name: "comments", run: () => supabase.from("comments").select("*").eq("user_id", userId) },
    { name: "reactions", run: () => supabase.from("reactions").select("*").eq("user_id", userId) },
    { name: "questions", run: () => supabase.from("questions").select("*").eq("user_id", userId) },
    {
      name: "answers",
      run: () => supabase.from("question_answers").select("*, place:places(name)").eq("user_id", userId),
    },
    {
      name: "want_to_go",
      run: () => supabase.from("want_to_go").select("*, place:places(name, area)").eq("user_id", userId),
    },
    { name: "share_links", run: () => supabase.from("shared_lists").select("*").eq("user_id", userId) },
    {
      name: "reports_you_sent",
      run: () => supabase.from("reports").select("id, kind, target_id, reason, details, created_at").eq("reporter_id", userId),
    },
    { name: "following", run: () => supabase.from("follows").select("following_id, created_at").eq("follower_id", userId) },
    { name: "followers", run: () => supabase.from("follows").select("follower_id, created_at").eq("following_id", userId) },
    { name: "old_logs_v1", run: () => supabase.from("logs_v1_backup").select("*").eq("user_id", userId) },
  ];

  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    about: "口袋 — 你的個人資料下載。照片連結 7 天內有效。",
  };
  const problems: string[] = [];
  const results = await Promise.all(sections.map((s) => s.run()));
  sections.forEach((s, i) => {
    const { data, error } = results[i];
    if (error) problems.push(`${s.name}: ${error.message}`);
    else out[s.name] = data;
  });

  // Show people as @handles instead of ids.
  const ids = new Set<string>();
  for (const f of (out.following as { following_id: string }[]) ?? []) ids.add(f.following_id);
  for (const f of (out.followers as { follower_id: string }[]) ?? []) ids.add(f.follower_id);
  for (const v of (out.visits as { companions?: { companion_user_id: string }[] }[]) ?? [])
    for (const c of v.companions ?? []) ids.add(c.companion_user_id);
  if (ids.size) {
    const { data } = await supabase.from("profiles").select("id, handle, display_name").in("id", [...ids]);
    out.people = data ?? [];
  }

  // Photo links that work without logging in, for 7 days.
  const paths = ((out.visits as { photos?: { storage_path: string }[] }[]) ?? []).flatMap((v) =>
    (v.photos ?? []).map((p) => p.storage_path),
  );
  if (paths.length) {
    const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, PHOTO_LINK_SECONDS);
    out.photo_links = (data ?? []).map((d) => ({ path: d.path, url: d.signedUrl }));
  }

  if (problems.length) out.not_included = problems;
  return out;
}

/** Save the data as a .json file on the phone/computer. */
export function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Every photo file in this person's folder (<user id>/<visit id>/<file>.jpg), including any left over. */
async function myPhotoPaths(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const { data: folders, error } = await bucket.list(userId, { limit: 1000 });
  if (error) throw error;
  const paths: string[] = [];
  for (const folder of folders ?? []) {
    if (folder.id) {
      paths.push(`${userId}/${folder.name}`); // a file sitting directly in the user folder
      continue;
    }
    const { data: files, error: e } = await bucket.list(`${userId}/${folder.name}`, { limit: 1000 });
    if (e) throw e;
    for (const f of files ?? []) if (f.id) paths.push(`${userId}/${folder.name}/${f.name}`);
  }
  return paths;
}

/**
 * Delete the account for good: photo files first (only the app can remove those),
 * then the account itself, which takes all of its rows with it. Then sign out on this device.
 */
export async function deleteMyAccount(supabase: SupabaseClient, userId: string) {
  const paths = await myPhotoPaths(supabase, userId);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
  await supabase.auth.signOut({ scope: "local" });
}
