// Friends' activity (SPEC v2 Phase 4): feed visits, reactions, comments, 問朋友 questions, tags, LINE.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Opens LINE's share screen with this text (and link). No in-app chat — SPEC v2. */
export function lineShareUrl(text: string, url?: string) {
  const message = url ? `${text}\n${url}` : text;
  return `https://line.me/R/share?text=${encodeURIComponent(message)}`;
}

// ── Feed ──

export interface FeedVisit {
  kind: "visit";
  id: string; // visit id
  rankingId: string;
  user_id: string;
  subcategory_id: number;
  score: number;
  note: string | null;
  visited_on: string;
  created_at: string;
  place: { id: string; name: string; area: string | null; lat: number | null; lng: number | null };
  label_ids: number[];
  /** 必點 */
  dishes: string[];
  /** 避雷 */
  skips: string[];
  companion_ids: string[];
  photo_paths: string[];
  reactions: string[]; // user ids who reacted
  comment_count: number;
}

interface VisitRow {
  id: string;
  user_id: string;
  public_note: string | null;
  visited_on: string;
  created_at: string;
  ranking: { id: string; subcategory_id: number; score: number | string };
  place: FeedVisit["place"];
  visit_labels: { label_id: number }[];
  visit_dishes: { dish_name: string; kind: "must" | "skip" }[];
  visit_companions: { companion_user_id: string }[];
  visit_photos: { storage_path: string; sort_order: number }[];
  reactions: { user_id: string }[];
  comments: { count: number }[];
}

/** Friends' visits the database lets you see (mutual friends, rankings marked 朋友可見), newest first. */
export async function loadFeedVisits(supabase: SupabaseClient, me: string, limit = 60): Promise<FeedVisit[]> {
  const { data, error } = await supabase
    .from("visits")
    .select(
      "id, user_id, public_note, visited_on, created_at," +
        " ranking:rankings!inner(id, subcategory_id, score)," +
        " place:places(id, name, area, lat, lng)," +
        " visit_labels(label_id), visit_dishes(dish_name, kind), visit_companions(companion_user_id)," +
        " visit_photos(storage_path, sort_order), reactions(user_id), comments(count)",
    )
    .neq("user_id", me)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as unknown as VisitRow[]).map((v) => ({
    kind: "visit",
    id: v.id,
    rankingId: v.ranking.id,
    user_id: v.user_id,
    subcategory_id: v.ranking.subcategory_id,
    score: Number(v.ranking.score),
    note: v.public_note,
    visited_on: v.visited_on,
    created_at: v.created_at,
    place: v.place,
    label_ids: v.visit_labels.map((x) => x.label_id),
    dishes: v.visit_dishes.filter((x) => x.kind !== "skip").map((x) => x.dish_name),
    skips: v.visit_dishes.filter((x) => x.kind === "skip").map((x) => x.dish_name),
    companion_ids: v.visit_companions.map((x) => x.companion_user_id),
    photo_paths: [...v.visit_photos].sort((a, b) => a.sort_order - b.sort_order).map((p) => p.storage_path),
    reactions: v.reactions.map((r) => r.user_id),
    comment_count: v.comments[0]?.count ?? 0,
  }));
}

// ── Reactions + comments ──

export async function setReaction(supabase: SupabaseClient, visitId: string, on: boolean) {
  const { error } = on
    ? await supabase.from("reactions").insert({ visit_id: visitId })
    : await supabase.from("reactions").delete().eq("visit_id", visitId);
  if (error && error.code !== "23505") throw error;
}

export interface Comment {
  id: string;
  user_id: string;
  visit_id: string;
  body: string;
  created_at: string;
}

export async function loadComments(supabase: SupabaseClient, visitId: string): Promise<Comment[]> {
  const { data } = await supabase
    .from("comments")
    .select("id, user_id, visit_id, body, created_at")
    .eq("visit_id", visitId)
    .order("created_at");
  return (data ?? []) as Comment[];
}

export async function addComment(supabase: SupabaseClient, visitId: string, body: string) {
  const { data, error } = await supabase
    .from("comments")
    .insert({ visit_id: visitId, body: body.trim() })
    .select("id, user_id, visit_id, body, created_at")
    .single();
  if (error) throw error;
  return data as Comment;
}

export async function deleteComment(supabase: SupabaseClient, id: string) {
  await supabase.from("comments").delete().eq("id", id);
}

// ── 問朋友 ──

export interface Answer {
  id: string;
  user_id: string;
  note: string | null;
  created_at: string;
  place: { id: string; name: string; area: string | null };
}

export interface Question {
  kind: "question";
  id: string;
  user_id: string;
  body: string;
  created_at: string;
  answers: Answer[];
}

/** Your questions and your mutual friends' questions, newest first. */
export async function loadQuestions(supabase: SupabaseClient, limit = 20): Promise<Question[]> {
  const { data } = await supabase
    .from("questions")
    .select(
      "id, user_id, body, created_at, question_answers(id, user_id, note, created_at, place:places(id, name, area))",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as unknown as (Omit<Question, "kind" | "answers"> & { question_answers: Answer[] })[]).map(
    (q) => ({
      kind: "question",
      id: q.id,
      user_id: q.user_id,
      body: q.body,
      created_at: q.created_at,
      answers: [...q.question_answers].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    }),
  );
}

export async function askQuestion(supabase: SupabaseClient, body: string) {
  const { error } = await supabase.from("questions").insert({ body: body.trim() });
  if (error) throw error;
}

export async function deleteQuestion(supabase: SupabaseClient, id: string) {
  await supabase.from("questions").delete().eq("id", id);
}

export async function answerQuestion(supabase: SupabaseClient, questionId: string, placeId: string, note: string) {
  const { error } = await supabase
    .from("question_answers")
    .insert({ question_id: questionId, place_id: placeId, note: note.trim() || null });
  if (error) throw error;
}

// ── Notifications ──

export interface CompanionTag {
  visit_id: string;
  tagger_id: string;
  tagger_name: string;
  place_id: string;
  place_name: string;
  visited_on: string;
  confirmed: boolean;
  created_at: string;
}

export async function loadCompanionTags(supabase: SupabaseClient): Promise<CompanionTag[]> {
  const { data } = await supabase.rpc("my_companion_tags");
  return (data ?? []) as CompanionTag[];
}

export async function confirmTag(supabase: SupabaseClient, visitId: string, me: string) {
  await supabase
    .from("visit_companions")
    .update({ confirmed: true })
    .eq("visit_id", visitId)
    .eq("companion_user_id", me);
}

/** L2: take yourself off a friend's visit. The database only lets you delete your own tag. */
export async function removeMyTag(supabase: SupabaseClient, visitId: string, me: string) {
  // .select() returns the rows actually deleted: zero means the database said no, not "done".
  const { data, error } = await supabase
    .from("visit_companions")
    .delete()
    .eq("visit_id", visitId)
    .eq("companion_user_id", me)
    .select("visit_id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("tag not removed");
}

export type Activity =
  | { kind: "tag"; at: string; tag: CompanionTag }
  | { kind: "comment"; at: string; who: string; body: string; place: string; placeId: string }
  | { kind: "reaction"; at: string; who: string; place: string; placeId: string }
  | { kind: "answer"; at: string; who: string; question: string; place: string; placeId: string };

/** Things that happened to you: tags, comments and likes on your visits, answers to your questions. */
export async function loadActivity(supabase: SupabaseClient, me: string): Promise<Activity[]> {
  const [tags, myVisits, myQuestions] = await Promise.all([
    loadCompanionTags(supabase),
    supabase
      .from("visits")
      .select(
        "id, place:places(id, name), comments(user_id, body, created_at), reactions(user_id, created_at)",
      )
      .eq("user_id", me)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("questions")
      .select("id, body, question_answers(user_id, created_at, place:places(id, name))")
      .eq("user_id", me)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  type V = {
    place: { id: string; name: string };
    comments: { user_id: string; body: string; created_at: string }[];
    reactions: { user_id: string; created_at: string }[];
  };
  type Q = { body: string; question_answers: { user_id: string; created_at: string; place: { id: string; name: string } }[] };

  const out: Activity[] = tags.map((t) => ({ kind: "tag", at: t.created_at, tag: t }));
  for (const v of (myVisits.data ?? []) as unknown as V[]) {
    for (const c of v.comments)
      if (c.user_id !== me)
        out.push({ kind: "comment", at: c.created_at, who: c.user_id, body: c.body, place: v.place.name, placeId: v.place.id });
    for (const r of v.reactions)
      if (r.user_id !== me)
        out.push({ kind: "reaction", at: r.created_at, who: r.user_id, place: v.place.name, placeId: v.place.id });
  }
  for (const q of (myQuestions.data ?? []) as unknown as Q[]) {
    for (const a of q.question_answers)
      if (a.user_id !== me)
        out.push({ kind: "answer", at: a.created_at, who: a.user_id, question: q.body, place: a.place.name, placeId: a.place.id });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80);
}

const SEEN_KEY = "koudai_activity_seen";
export function activitySeenAt(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    return "";
  }
}
export function markActivitySeen() {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString());
  } catch {
    // storage unavailable — the badge just stays
  }
}
