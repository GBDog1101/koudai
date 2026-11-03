"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

// Bottom sheet on 排名: make a read-only link for the list you're looking at.
export default function ShareListSheet({
  categoryId,
  subId,
  title,
  onClose,
}: {
  categoryId: number;
  subId: number | null;
  title: string;
  onClose: () => void;
}) {
  const [linkId, setLinkId] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Already shared this exact list? Reuse that link.
  useEffect(() => {
    let q = createClient().from("shared_lists").select("id").eq("category_id", categoryId);
    q = subId ? q.eq("subcategory_id", subId) : q.is("subcategory_id", null);
    q.limit(1).then(({ data }) => setLinkId(data?.[0]?.id ?? null));
  }, [categoryId, subId]);

  const url = linkId && typeof window !== "undefined" ? `${window.location.origin}/share/${linkId}` : "";

  async function create() {
    setBusy(true);
    const { data } = await createClient()
      .from("shared_lists")
      .insert({ category_id: categoryId, subcategory_id: subId })
      .select("id")
      .single();
    setLinkId(data?.id ?? null);
    setBusy(false);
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
            任何拿到連結的人都能看到這份清單(包括沒設成朋友可見的地方),不需要帳號。
          </p>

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
