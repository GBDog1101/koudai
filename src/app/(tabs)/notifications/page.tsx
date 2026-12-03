"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { RemoveTagSheet } from "@/components/RemoveTagSheet";
import { Card } from "@/components/ui";
import { loadProfiles, timeAgo, type Profile } from "@/lib/friends";
import { activitySeenAt, confirmTag, loadActivity, markActivitySeen, type Activity, type CompanionTag } from "@/lib/social";
import { createClient } from "@/lib/supabase/client";

// 通知: tags, comments and likes on your visits, answers to your questions.
export default function NotificationsPage() {
  const [me, setMe] = useState("");
  const [items, setItems] = useState<Activity[] | null>(null);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [removing, setRemoving] = useState<CompanionTag | null>(null);
  const [seenBefore] = useState(() => (typeof window === "undefined" ? "" : activitySeenAt()));

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      const myId = data.user?.id ?? "";
      setMe(myId);
      const list = await loadActivity(supabase, myId);
      setItems(list);
      const ids = list.flatMap((a) => (a.kind === "tag" ? [a.tag.tagger_id] : [a.who]));
      setPeople(await loadProfiles(supabase, [...new Set(ids)]));
      markActivitySeen();
    })().catch(() => setItems([]));
  }, []);

  async function confirm(visitId: string) {
    await confirmTag(createClient(), visitId, me);
    setItems((all) =>
      all?.map((a) => (a.kind === "tag" && a.tag.visit_id === visitId ? { ...a, tag: { ...a.tag, confirmed: true } } : a)) ??
      null,
    );
  }

  function removed(visitId: string) {
    setItems((all) => all?.filter((a) => !(a.kind === "tag" && a.tag.visit_id === visitId)) ?? null);
    setRemoving(null);
  }

  const name = (id: string) => people.get(id)?.display_name ?? "朋友";

  return (
    <div>
      <h1 className="mb-6 font-serif text-2xl font-bold">通知</h1>
      {items === null ? (
        <p className="text-muted">載入中…</p>
      ) : items.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">還沒有通知。朋友回覆、標記你時會出現在這裡。</Card>
      ) : (
        <Card className="px-5">
          <ul>
            {items.map((a, i) => {
              const isNew = a.at > seenBefore;
              const who = a.kind === "tag" ? a.tag.tagger_name : name(a.who);
              const placeId = a.kind === "tag" ? a.tag.place_id : a.placeId;
              return (
                <li key={i} className="flex items-start gap-3 border-b border-divider py-4 last:border-0">
                  <Avatar name={who} size={36} />
                  <div className="min-w-0 flex-1 text-sm">
                    <Link href={`/map?place=${placeId}`} className="block">
                      <b>{who}</b>{" "}
                      {a.kind === "tag" && (
                        <>
                          標記你一起去了 <b className="font-serif">{a.tag.place_name}</b>
                          <span className="text-muted">({a.tag.visited_on.replaceAll("-", "/")})</span>
                        </>
                      )}
                      {a.kind === "comment" && (
                        <>
                          在 <b className="font-serif">{a.place}</b> 留言:「{a.body}」
                        </>
                      )}
                      {a.kind === "reaction" && (
                        <>
                          喜歡你在 <b className="font-serif">{a.place}</b> 的紀錄
                        </>
                      )}
                      {a.kind === "answer" && (
                        <>
                          回答「{a.question}」:推薦 <b className="font-serif">{a.place}</b>
                        </>
                      )}
                    </Link>
                    <p className="mt-1 text-xs text-muted">
                      {timeAgo(a.at)}
                      {isNew && <span className="ml-2 font-bold text-accent">新</span>}
                    </p>
                    {a.kind === "tag" && (
                      <div className="mt-2 flex items-center gap-2">
                        {a.tag.confirmed ? (
                          <span className="text-xs text-muted">已確認</span>
                        ) : (
                          <button
                            onClick={() => confirm(a.tag.visit_id)}
                            className="min-h-10 rounded-full bg-ink px-4 text-sm font-bold text-white"
                          >
                            確認我也有去
                          </button>
                        )}
                        <button
                          onClick={() => setRemoving(a.tag)}
                          className={
                            a.tag.confirmed
                              ? "min-h-10 px-2 text-xs text-muted underline"
                              : "min-h-10 rounded-full border border-hairline px-4 text-sm font-bold"
                          }
                        >
                          移除標記
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {removing && (
        <RemoveTagSheet
          visitId={removing.visit_id}
          me={me}
          tagger={removing.tagger_name}
          place={removing.place_name}
          onDone={() => removed(removing.visit_id)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
