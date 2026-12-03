"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Button, Card } from "@/components/ui";
import { REPORT_REASONS, sendReport, type ReportKind, type ReportReason } from "@/lib/reports";
import { createClient } from "@/lib/supabase/client";

const WHAT: Record<ReportKind, string> = {
  visit: "這則紀錄",
  comment: "這則留言",
  question: "這個問題",
  answer: "這個推薦",
  profile: "這個人",
};

// L4 檢舉: pick a reason, optionally explain, send. Only the Pokodai team sees reports.
export function ReportSheet({
  kind,
  targetId,
  who,
  onClose,
  onReported,
}: {
  kind: ReportKind;
  targetId: string;
  who: string;
  onClose: () => void;
  onReported: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"" | "ok" | "already">("");
  const [error, setError] = useState("");

  async function send() {
    if (!reason) return;
    setBusy(true);
    setError("");
    try {
      setDone(await sendReport(createClient(), kind, targetId, reason, details));
      onReported();
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg.includes("too many") ? "今天檢舉太多次了,請明天再試。" : "送出失敗,請再試一次。");
    }
    setBusy(false);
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
      <Card className="m-3 mb-[calc(12px+env(safe-area-inset-bottom))] max-h-[85dvh] w-full max-w-[406px] overflow-y-auto p-6">
        <div onClick={(e) => e.stopPropagation()}>
          {done ? (
            <>
              <p className="font-serif text-xl font-bold">{done === "ok" ? "已收到檢舉" : "你已經檢舉過了"}</p>
              <p className="mt-3 text-sm text-muted">
                謝謝你。我們會盡快查看並處理,{who} 不會知道是誰檢舉的。
                {"如果不想再看到對方的內容,也可以在「朋友」頁取消追蹤。"}
              </p>
              <Button className="mt-5 w-full" onClick={onClose}>
                好
              </Button>
            </>
          ) : (
            <>
              <p className="font-serif text-xl font-bold">檢舉{WHAT[kind]}</p>
              <p className="mt-1 text-sm text-muted">只有 Pokodai 團隊會看到檢舉內容,{who} 不會知道是誰檢舉的。</p>
              <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label="檢舉原因">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r.id}
                    role="radio"
                    aria-checked={reason === r.id}
                    onClick={() => setReason(r.id)}
                    className={`min-h-11 rounded-2xl border px-4 text-left text-sm ${
                      reason === r.id ? "border-ink bg-ink font-bold text-white" : "border-hairline"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder="想補充說明的話(可不填)"
                aria-label="補充說明"
                className="mt-3 w-full rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm outline-none focus:border-ink"
              />
              <Button className="mt-4 w-full" disabled={!reason || busy} onClick={send}>
                {busy ? "送出中…" : "送出檢舉"}
              </Button>
              {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
              <button onClick={onClose} disabled={busy} className="mt-3 min-h-11 w-full text-sm text-muted">
                取消
              </button>
            </>
          )}
        </div>
      </Card>
    </div>,
    document.body,
  );
}
