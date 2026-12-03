"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Button, Card } from "@/components/ui";
import { removeMyTag } from "@/lib/social";
import { createClient } from "@/lib/supabase/client";

// L2: "take my name off this visit". Opened from 通知, the feed and a place's visits.
export function RemoveTagSheet({
  visitId,
  me,
  tagger,
  place,
  onDone,
  onClose,
}: {
  visitId: string;
  me: string;
  tagger: string;
  place: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await removeMyTag(createClient(), visitId, me);
      onDone();
    } catch {
      setError("移除沒有完成,請再試一次。");
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null; // only ever opened by a tap, in the browser
  return createPortal(
    // Stop clicks here from reaching the card behind (React passes them through portals).
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30"
      onClick={(e) => {
        e.stopPropagation();
        if (!busy) onClose();
      }}
    >
      <Card className="m-3 mb-[calc(12px+env(safe-area-inset-bottom))] w-full max-w-[406px] p-6">
        <div onClick={(e) => e.stopPropagation()}>
          <p className="font-serif text-xl font-bold">移除你的標記?</p>
          <p className="mt-3 text-sm text-muted">
            {tagger} 在 <b className="font-serif text-ink">{place}</b> 的紀錄上標記了你。
            {"移除後,你的名字不會再出現在這次造訪上。對方的紀錄會保留,也不會收到通知。"}
          </p>
          <Button className="mt-5 w-full" disabled={busy} onClick={remove}>
            {busy ? "移除中…" : "移除標記"}
          </Button>
          {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
          <button onClick={onClose} disabled={busy} className="mt-3 min-h-11 w-full text-sm text-muted">
            取消
          </button>
        </div>
      </Card>
    </div>,
    document.body,
  );
}
