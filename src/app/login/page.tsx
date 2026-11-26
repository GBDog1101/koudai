"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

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

  const redirectTo = () => `${window.location.origin}/auth/callback`;

  async function signInWithGoogle() {
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo() },
    });
    if (error) {
      setStatus("error");
      setMessage("Google 登入失敗:" + error.message);
    }
  }

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo() },
    });
    if (error) {
      setStatus("error");
      setMessage(
        /rate limit/i.test(error.message)
          ? "登入信寄太多次了,請稍等一小時左右再試,或改用 Google 登入。"
          : "寄信失敗:" + error.message,
      );
    } else {
      setStatus("sent");
    }
  }

  return (
    <main className="px-4 pt-16">
      <h1 className="font-serif text-4xl font-bold">口袋</h1>
      <p className="mt-2 text-muted">不看陌生人的星星,看朋友的排名</p>

      <Card className="mt-10 p-6">
        <Button variant="secondary" className="w-full" onClick={signInWithGoogle}>
          使用 Google 登入
        </Button>

        <div className="my-6 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-divider" />或<span className="h-px flex-1 bg-divider" />
        </div>

        {status === "sent" ? (
          <p className="text-sm">
            登入連結已寄到 <b>{email}</b>。請在<b>同一個瀏覽器</b>打開信中的連結。
          </p>
        ) : (
          <form onSubmit={sendMagicLink} className="flex flex-col gap-3">
            <label htmlFor="email" className="section-label">
              EMAIL
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-12 rounded-full border border-hairline bg-surface px-5 outline-none focus:border-ink"
            />
            <Button type="submit" disabled={status === "sending"}>
              {status === "sending" ? "寄送中…" : "寄登入連結給我"}
            </Button>
          </form>
        )}
        {status === "error" && <p className="mt-3 text-sm text-accent">{message}</p>}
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
