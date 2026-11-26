"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

// Bottom sheet on 排名: make a read-only link for the list you're looking at.
// The link shows only places set to 朋友可見, unless the switch below includes private ones too.
export default function ShareListSheet({
  categoryId,
  subId,
  title,
  friendsCount,
  privateCount,
  onClose,
}: {
  categoryId: number;
  subId: number | null;
  title: string;
  friendsCount: number;
  privateCount: number;
  onClose: () => void;
}) {
  const [linkId, setLinkId] = useState<string | null | undefined>(undefined);
  const [includePrivate, setIncludePrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  // Already shared this exact list? Reuse that link.
  useEffect(() => {
    let q = createClient().from("shared_lists").select("id, include_private").eq("category_id", categoryId);
    q = subId ? q.eq("subcategory_id", subId) : q.is("subcategory_id", null);
    q.limit(1).then(({ data }) => {
      setLinkId(data?.[0]?.id ?? null);
      setIncludePrivate(data?.[0]?.include_private ?? false);
    });
  }, [categoryId, subId]);

  const shown = friendsCount + (includePrivate ? privateCount : 0);

  const url = linkId && typeof window !== "undefined" ? `${window.location.origin}/share/${linkId}` : "";

  async function create() {
    setBusy(true);
    setFailed(false);
    const { data, error } = await createClient()
      .from("shared_lists")
      .insert({ category_id: categoryId, subcategory_id: subId, include_private: includePrivate })
      .select("id")
      .single();
    if (error) setFailed(true);
    setLinkId(data?.id ?? null);
    setBusy(false);
  }

  async function toggleIncludePrivate() {
    const next = !includePrivate;
    setIncludePrivate(next);
    if (!linkId) return; // no link yet: the choice is saved when the link is made
    setFailed(false);
    const { error } = await createClient()
      .from("shared_lists")
      .update({ include_private: next })
      .eq("id", linkId);
    if (error) {
      setIncludePrivate(!next);
      setFailed(true);
    }
  }

  async function stop() {
    if (!linkId || !confirm("停止分享?已經拿到連結的人就打不開了。")) return;
    await createClient().from("shared_lists").delete().eq("id", linkId);
    setLinkId(null);
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: `我的${title}排名`, url });
        return;
      } catch {
        // cancelled — fall back to copy
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/30" onClick={onClose}>
      <Card className="m-3 mb-[calc(12px+env(safe-area-inset-bottom))] w-full max-w-[406px] p-6">
        <div onClick={(e) => e.stopPropagation()}>
          <p className="font-serif text-xl font-bold">分享「{title}」</p>
          <p className="mt-2 text-sm text-muted">
            任何拿到連結的人都能打開,不需要帳號。連結會顯示 {shown} 個地方
            {includePrivate || privateCount === 0 ? "。" : `,另外 ${privateCount} 個只有你看得到的不會出現。`}
          </p>

          {privateCount > 0 && (
            <button
              type="button"
              role="switch"
              aria-checked={includePrivate}
              onClick={toggleIncludePrivate}
              className="mt-4 flex min-h-12 w-full items-center justify-between gap-4 text-left"
            >
              <span>
                <span className="block font-medium">也包括只有我看得到的地方</span>
                <span className="block text-xs text-muted">
                  {includePrivate ? `這 ${privateCount} 個地方也會出現在連結裡` : "關閉時,只顯示朋友可見的地方"}
                </span>
              </span>
              <span
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  includePrivate ? "bg-ink" : "bg-hairline"
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                    includePrivate ? "left-6" : "left-1"
                  }`}
                />
              </span>
            </button>
          )}

          {shown === 0 && (
            <p className="mt-3 text-sm text-muted">
              目前沒有朋友可見的地方,連結打開會是空的。可以打開上面的開關,或在記錄時設成「朋友可以看到」。
            </p>
          )}
          {failed && <p className="mt-3 text-sm text-red-700">沒有儲存成功,請再試一次。</p>}

          {linkId === undefined ? (
            <p className="mt-4 text-sm text-muted">載入中…</p>
          ) : linkId ? (
            <>
              <p className="mt-4 break-all rounded-2xl bg-bg px-4 py-3 text-sm">{url}</p>
              <div className="mt-4 flex gap-2">
                <Button className="flex-1" onClick={share}>
                  {copied ? "已複製" : "分享連結"}
                </Button>
                <Button variant="secondary" onClick={stop}>
                  停止分享
                </Button>
              </div>
            </>
          ) : (
            <Button className="mt-4 w-full" disabled={busy} onClick={create}>
              建立分享連結
            </Button>
          )}
          <button onClick={onClose} className="mt-3 min-h-11 w-full text-sm text-muted">
            關閉
          </button>
        </div>
      </Card>
    </div>
  );
}
