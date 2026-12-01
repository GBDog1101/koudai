"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { collectMyData, deleteMyAccount, downloadJson } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";

// 我的 → 你的資料: download everything, or delete the account for good.
export function AccountCard({ userId }: { userId: string }) {
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function download() {
    setDownloading(true);
    setDownloadMsg("");
    try {
      const data = await collectMyData(createClient(), userId);
      const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" }); // 2026-12-01
      downloadJson(data, `koudai-資料-${day}.json`);
      setDownloadMsg("已下載。照片連結 7 天內有效。");
    } catch {
      setDownloadMsg("下載失敗,請再試一次。");
    }
    setDownloading(false);
  }

  return (
    <Card className="mt-6 p-6">
      <p className="section-label mb-2">你的資料</p>
      <p className="text-sm text-muted">下載你在口袋建立的所有內容,或永久刪除帳號。</p>
      <Button variant="secondary" className="mt-4 w-full" disabled={downloading} onClick={download}>
        {downloading ? "準備中…" : "下載我的資料"}
      </Button>
      {downloadMsg && <p className="mt-2 text-sm text-muted">{downloadMsg}</p>}
      <button onClick={() => setDeleting(true)} className="mt-3 min-h-11 w-full text-sm font-bold text-red-700">
        刪除帳號
      </button>
      {deleting && <DeleteAccountSheet userId={userId} onClose={() => setDeleting(false)} />}
    </Card>
  );
}

function DeleteAccountSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [handle, setHandle] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The saved handle (not whatever is half-typed in the profile form).
  useEffect(() => {
    createClient()
      .from("profiles")
      .select("handle")
      .eq("id", userId)
      .single()
      .then(({ data }) => setHandle(data?.handle ?? ""));
  }, [userId]);

  const matches = !!handle && typed.trim().replace(/^@/, "").toLowerCase() === handle;

  async function confirmDelete() {
    if (!matches) return;
    setBusy(true);
    setError("");
    try {
      await deleteMyAccount(createClient(), userId);
      window.location.replace("/login?deleted=1"); // full reload so nothing from the old session lingers
    } catch {
      setError("刪除沒有完成,請再試一次。如果一直失敗,請寫信到 pokodai1102@gmail.com。");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/30" onClick={busy ? undefined : onClose}>
      <Card className="m-3 mb-[calc(12px+env(safe-area-inset-bottom))] max-h-[85dvh] w-full max-w-[406px] overflow-y-auto p-6">
        <div onClick={(e) => e.stopPropagation()}>
          <p className="font-serif text-xl font-bold">永久刪除帳號?</p>

          <p className="mt-3 text-sm font-bold">會被刪除:</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted">
            <li>你的個人檔案、排名、造訪記錄、筆記和照片</li>
            <li>你的留言、表情回應、問題和回答</li>
            <li>你建立的清單(共同編輯者也會看不到)和分享連結</li>
            <li>追蹤關係,以及朋友對你的標記</li>
          </ul>
          <p className="mt-3 text-sm font-bold">會保留,但不再顯示你的名字:</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted">
            <li>你新增到地圖上的地方、你新增的細項</li>
            <li>你加進朋友清單裡的地方</li>
          </ul>
          <p className="mt-3 text-sm font-bold text-red-700">刪除後無法復原。想留一份的話,請先按「下載我的資料」。</p>

          <label className="mt-4 flex flex-col gap-2">
            <span className="text-sm">
              輸入你的帳號名稱 <b>@{handle ?? "…"}</b> 確認
            </span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={handle ? `@${handle}` : ""}
              className="min-h-12 rounded-full border border-hairline bg-surface px-5 outline-none focus:border-ink"
            />
          </label>

          <Button
            className="mt-4 w-full bg-red-700!"
            disabled={!matches || busy}
            onClick={confirmDelete}
          >
            {busy ? "刪除中…" : "永久刪除我的帳號"}
          </Button>
          {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
          <button onClick={onClose} disabled={busy} className="mt-3 min-h-11 w-full text-sm text-muted">
            取消
          </button>
        </div>
      </Card>
    </div>
  );
}
