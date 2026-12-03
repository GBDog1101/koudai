"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

// Google is the only way in. Google refuses to sign in inside apps' built-in browsers
// (LINE, Instagram, Facebook, Threads…), so there we ask people to open Safari/Chrome instead.
type InApp = "line" | "other" | null;

function detectInApp(ua: string): InApp {
  if (/\bLine\//i.test(ua)) return "line";
  if (/Instagram|FBAN|FBAV|FB_IAB|Barcelona|Threads|MicroMessenger/i.test(ua)) return "other";
  return null;
}

/** Only paths on our own site, e.g. /invite/abc — never another website. */
function safeNext(value: string | null): string | null {
  return value && /^\/(?![/\\])/.test(value) ? value : null;
}

export default function LoginPage() {
  const [inApp, setInApp] = useState<InApp>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [deleted, setDeleted] = useState(false);

  // Read the browser and the address after the page loads (they don't exist on the server).
  useEffect(() => {
    setInApp(detectInApp(navigator.userAgent));
    const params = new URLSearchParams(window.location.search);
    if (params.get("error")) setFailed(true);
    if (params.get("deleted")) setDeleted(true);
    // The page they were trying to open travels in the address, so it survives
    // switching from LINE to Safari. The login callback reads it from this cookie.
    const next = safeNext(params.get("next"));
    if (next) {
      document.cookie = `koudai_next=${encodeURIComponent(next)}; path=/; max-age=1800; samesite=lax`;
    }
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <main className="px-4 pt-16">
        <Card className="p-6">
          <h1 className="font-serif text-xl font-bold">還差一步設定</h1>
          <p className="mt-2 text-sm text-muted">
            找不到 Supabase 金鑰。請依照 SETUP.md 建立 .env.local,然後重新啟動 npm run dev。
          </p>
        </Card>
      </main>
    );
  }

  async function signInWithGoogle() {
    setFailed(false);
    setMessage("");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setMessage("Google 登入失敗:" + error.message);
  }

  function openInBrowser() {
    // LINE opens the page in the phone's normal browser when this is in the address.
    const url = new URL(window.location.href);
    url.searchParams.set("openExternalBrowser", "1");
    window.location.href = url.toString();
  }

  async function copyLink() {
    const url = new URL(window.location.href);
    url.searchParams.delete("openExternalBrowser");
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
    } catch {
      window.prompt("複製這個連結,貼到 Safari 或 Chrome:", url.toString());
    }
  }

  return (
    <main className="px-4 pt-16">
      <h1 className="font-serif text-4xl font-bold">Pokodai 口袋</h1>
      <p className="mt-2 text-muted">不看陌生人的星星,看朋友的排名</p>

      {deleted && (
        <p className="mt-6 rounded-2xl bg-surface px-4 py-3 text-sm">你的帳號和所有內容已經刪除。謝謝你用過口袋。</p>
      )}
      <Card className="mt-10 p-6">
        {inApp ? (
          <>
            <p className="font-serif text-lg font-bold">請用 Safari 或 Chrome 打開</p>
            <p className="mt-2 text-sm text-muted">
              Google 不允許在{inApp === "line" ? " LINE " : " App "}內建的瀏覽器登入。
              {inApp === "line"
                ? "按下面的按鈕,會用手機的瀏覽器打開這一頁。"
                : "點右上角的「⋯」選「用瀏覽器開啟」,或複製連結貼到 Safari / Chrome。"}
            </p>
            {inApp === "line" ? (
              <Button className="mt-5 w-full" onClick={openInBrowser}>
                用瀏覽器打開
              </Button>
            ) : (
              <Button className="mt-5 w-full" onClick={copyLink}>
                {copied ? "已複製,貼到 Safari 或 Chrome" : "複製連結"}
              </Button>
            )}
          </>
        ) : (
          <Button className="w-full" onClick={signInWithGoogle}>
            使用 Google 登入
          </Button>
        )}
        {failed && !message && <p className="mt-3 text-sm text-accent">登入沒有完成,請再試一次。</p>}
        {message && <p className="mt-3 text-sm text-accent">{message}</p>}
      </Card>
      <p className="mt-6 px-2 text-center text-xs leading-5 text-muted">
        登入即表示你同意口袋的
        <Link href="/terms" className="underline">
          服務條款
        </Link>
        和
        <Link href="/privacy" className="underline">
          隱私權政策
        </Link>
        。
      </p>
    </main>
  );
}
