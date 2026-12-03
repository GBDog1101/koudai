"use client";

import Link from "next/link";
import { useState } from "react";
import Avatar from "@/components/Avatar";
import { RemoveTagSheet } from "@/components/RemoveTagSheet";
import { ReportSheet } from "@/components/ReportSheet";
import { MustSkipLines } from "@/components/MustSkip";
import { PhotoViewer } from "@/components/PhotoViewer";
import { TierBadge, useTierPack } from "@/components/TierBadge";
import { Card } from "@/components/ui";
import type { Label } from "@/lib/details";
import { timeAgo, type Profile } from "@/lib/friends";
import type { Lookup } from "@/lib/mapData";
import {
  addComment,
  deleteComment,
  lineShareUrl,
  loadComments,
  setReaction,
  type Comment,
  type FeedVisit,
} from "@/lib/social";
import { createClient } from "@/lib/supabase/client";
import { tierOf, tierPhrase } from "@/lib/tiers";

// One friend's visit in 動態.
export default function VisitCard({
  v,
  me,
  people,
  lookup,
  labels,
  photoUrls,
  isWant,
  iRanked,
  onToggleWant,
}: {
  v: FeedVisit;
  me: string;
  people: Map<string, Profile>;
  lookup: Lookup;
  labels: Label[];
  photoUrls: Map<string, string>;
  isWant: boolean;
  /** You've ranked this place yourself → 我的紀錄 instead of 我也去過. */
  iRanked: boolean;
  onToggleWant: () => void;
}) {
  const cat = lookup.categoryOfSub.get(v.subcategory_id);
  const sub = lookup.sub.get(v.subcategory_id);
  const name = (id: string) => (id === me ? "你" : people.get(id)?.display_name ?? "朋友");

  const [liked, setLiked] = useState(v.reactions.includes(me));
  // L2: you can take your own name off a friend's visit.
  const [companions, setCompanions] = useState(v.companion_ids);
  const [removingTag, setRemovingTag] = useState(false);
  // L4 檢舉: this visit, or one of its comments.
  const [reporting, setReporting] = useState<{ kind: "visit" | "comment"; id: string; who: string } | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const taggedMe = v.user_id !== me && companions.includes(me);
  const [likeCount, setLikeCount] = useState(v.reactions.length);
  const [commentCount, setCommentCount] = useState(v.comment_count);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const pack = useTierPack();
  const [viewing, setViewing] = useState<number | null>(null);

  if (!cat || !sub) return null;
  const shownPhotos = v.photo_paths.map((p) => photoUrls.get(p)).filter((u): u is string => !!u);

  async function toggleLike() {
    const next = !liked;
    setLiked(next);
    setLikeCount((c) => c + (next ? 1 : -1));
    try {
      await setReaction(createClient(), v.id, next);
    } catch {
      setLiked(!next);
      setLikeCount((c) => c + (next ? -1 : 1));
    }
  }

  async function toggleComments() {
    const next = !open;
    setOpen(next);
    if (next && comments === null) setComments(await loadComments(createClient(), v.id));
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    const c = await addComment(createClient(), v.id, draft);
    setComments((all) => [...(all ?? []), c]);
    setCommentCount((n) => n + 1);
    setDraft("");
  }

  async function remove(c: Comment) {
    await deleteComment(createClient(), c.id);
    setComments((all) => all?.filter((x) => x.id !== c.id) ?? null);
    setCommentCount((n) => n - 1);
  }

  const shareText = `${name(v.user_id)} 在口袋把「${v.place.name}」排在 ${tierPhrase(tierOf(v.score), pack)}${v.note ? `:「${v.note}」` : ""}`;

  return (
    <Card className="p-5">
      {/* Who, with whom, when */}
      <div className="flex items-center gap-3">
        <Avatar name={name(v.user_id)} size={36} />
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-bold">{name(v.user_id)}</span>
          {companions.length > 0 && <span className="text-muted"> 和 {companions.map(name).join("、")}</span>}
          <span className="text-muted"> · {timeAgo(v.created_at)}</span>
        </p>
        {v.user_id !== me && (
          <button
            onClick={() => setReporting({ kind: "visit", id: v.id, who: name(v.user_id) })}
            aria-label="檢舉這則紀錄"
            className="min-h-11 shrink-0 px-2 text-lg leading-none text-muted"
          >
            {reported.has(v.id) ? <span className="text-xs">已檢舉</span> : "⋯"}
          </button>
        )}
      </div>
      {reporting && (
        <ReportSheet
          kind={reporting.kind}
          targetId={reporting.id}
          who={reporting.who}
          onReported={() => setReported((r) => new Set(r).add(reporting.id))}
          onClose={() => setReporting(null)}
        />
      )}
      {taggedMe && (
        <button onClick={() => setRemovingTag(true)} className="ml-12 min-h-9 text-xs text-muted underline">
          移除我的標記
        </button>
      )}
      {removingTag && (
        <RemoveTagSheet
          visitId={v.id}
          me={me}
          tagger={name(v.user_id)}
          place={v.place.name}
          onDone={() => {
            setCompanions((c) => c.filter((id) => id !== me));
            setRemovingTag(false);
          }}
          onClose={() => setRemovingTag(false)}
        />
      )}

      {/* Place */}
      <Link href={`/map?log=${v.rankingId}`} className="mt-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold" style={{ color: cat.color_text }}>
            {[v.place.area, `${cat.name} › ${sub.name}`].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-1 truncate font-serif text-xl font-bold">{v.place.name}</p>
        </div>
        <TierBadge tier={tierOf(v.score)} size={52} />
      </Link>

      {/* Photos */}
      {v.photo_paths.length > 0 && (
        <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
          {v.photo_paths.map((p) => {
            const url = photoUrls.get(p);
            return (
              <button
                key={p}
                type="button"
                aria-label="放大照片"
                disabled={!url}
                onClick={() => url && setViewing(shownPhotos.indexOf(url))}
                className="h-32 w-32 shrink-0 overflow-hidden rounded-2xl"
                style={{ background: cat.color_tint ?? "#F0F1EC" }}
              >
                {url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
                )}
              </button>
            );
          })}
        </div>
      )}
      {viewing !== null && (
        <PhotoViewer urls={shownPhotos} start={viewing} onClose={() => setViewing(null)} />
      )}

      {/* Labels */}
      {v.label_ids.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {v.label_ids.map((id) => (
            <span key={id} className="rounded-full bg-bg px-3 py-1 text-xs font-medium text-muted">
              {labels.find((l) => l.id === id)?.name}
            </span>
          ))}
        </div>
      )}

      {v.note && <p className="mt-3 text-sm">「{v.note}」</p>}
      <MustSkipLines must={v.dishes} skip={v.skips} className="mt-2" />

      {/* Reactions + comments */}
      <div className="mt-3 flex items-center gap-1 text-sm text-muted">
        <button onClick={toggleLike} aria-pressed={liked} className="flex min-h-11 items-center gap-1.5 px-1">
          <svg width="18" height="18" viewBox="0 0 24 24" fill={liked ? "#D9643F" : "none"} stroke={liked ? "#D9643F" : "currentColor"} strokeWidth="1.8" aria-hidden>
            <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" strokeLinejoin="round" />
          </svg>
          {likeCount > 0 && likeCount}
          <span className="sr-only">讚</span>
        </button>
        <button onClick={toggleComments} aria-expanded={open} className="flex min-h-11 items-center gap-1.5 px-2">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M5 18.5V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8Z" strokeLinejoin="round" />
          </svg>
          {commentCount > 0 ? commentCount : "留言"}
        </button>
        <a
          href={lineShareUrl(shareText, typeof window !== "undefined" ? window.location.origin : undefined)}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto flex min-h-11 items-center px-1 text-xs font-bold text-[#06C755]"
        >
          分享到 LINE
        </a>
      </div>

      {open && (
        <div className="mt-1 rounded-2xl bg-bg p-3">
          {comments === null ? (
            <p className="text-sm text-muted">載入中…</p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="flex items-start gap-2 py-1.5 text-sm">
                <p className="min-w-0 flex-1">
                  <b>{name(c.user_id)}</b> {c.body}
                </p>
                {c.user_id !== me &&
                  (reported.has(c.id) ? (
                    <span className="shrink-0 px-1 text-xs text-muted">已檢舉</span>
                  ) : (
                    <button
                      onClick={() => setReporting({ kind: "comment", id: c.id, who: name(c.user_id) })}
                      className="shrink-0 px-1 text-xs text-muted"
                    >
                      檢舉
                    </button>
                  ))}
                {(c.user_id === me || v.user_id === me) && (
                  <button onClick={() => remove(c)} aria-label="刪除留言" className="shrink-0 px-1 text-xs text-muted">
                    ✕
                  </button>
                )}
              </div>
            ))
          )}
          <form onSubmit={send} className="mt-2 flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={300}
              placeholder="留言…"
              aria-label="留言"
              className="min-h-11 min-w-0 flex-1 rounded-full border border-hairline bg-surface px-4 text-sm outline-none focus:border-ink"
            />
            <button type="submit" disabled={!draft.trim()} className="min-h-11 rounded-full bg-ink px-4 text-sm font-bold text-white disabled:opacity-40">
              送出
            </button>
          </form>
        </div>
      )}

      {/* Main buttons */}
      <div className="mt-3 flex gap-2">
        <button
          onClick={onToggleWant}
          aria-pressed={isWant}
          className={`flex min-h-11 flex-1 items-center justify-center rounded-full text-sm font-bold ${
            isWant ? "bg-ink text-white" : "border border-hairline bg-surface"
          }`}
        >
          {isWant ? "已想去" : "想去"}
        </button>
        <Link
          href={iRanked ? `/map?place=${v.place.id}` : `/map?place=${v.place.id}&record=1`}
          className="flex min-h-11 flex-1 items-center justify-center rounded-full border border-hairline bg-surface text-sm font-bold"
        >
          {iRanked ? "我的紀錄" : "我也去過"}
        </Link>
      </div>
    </Card>
  );
}
