"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountCard } from "@/components/AccountCard";
import { InstallCard } from "@/components/InstallCard";
import { SharingCard } from "@/components/ProfileExtras";
import { TierPackPicker } from "@/components/TierBadge";
import { Button, Card } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      setEmail(data.user.email ?? "");
      setUserId(data.user.id);
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, handle")
        .eq("id", data.user.id)
        .single();
      if (profile) {
        setDisplayName(profile.display_name);
        setHandle(profile.handle);
      }
      setLoading(false);
    })();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await createClient()
      .from("profiles")
      .update({ display_name: displayName.trim(), handle: handle.trim().toLowerCase() })
      .eq("id", userId);
    if (!error) setMessage("已儲存");
    else if (error.code === "23505") setMessage("這個帳號名稱已經有人用了");
    else if (error.code === "23514") setMessage("帳號名稱只能用 3–20 個小寫英文、數字或底線");
    else setMessage("儲存失敗:" + error.message);
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (loading) return <p className="text-muted">載入中…</p>;

  return (
    <div>
      <h1 className="mb-6 font-serif text-2xl font-bold">我的</h1>
      <Card className="p-6">
        <form onSubmit={save} className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ink font-serif text-xl font-bold text-white">
              {displayName.slice(0, 1) || "?"}
            </div>
            <p className="text-sm text-muted">{email}</p>
          </div>
          <label className="flex flex-col gap-2">
            <span className="section-label">顯示名稱</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={30}
              className="min-h-12 rounded-full border border-hairline px-5 outline-none focus:border-ink"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="section-label">帳號名稱 @</span>
            <input
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              maxLength={20}
              className="min-h-12 rounded-full border border-hairline px-5 outline-none focus:border-ink"
            />
          </label>
          <Button type="submit">儲存</Button>
          {message && <p className="text-sm text-muted">{message}</p>}
        </form>
      </Card>
      <Link
        href="/friends"
        className="mt-6 flex min-h-14 items-center justify-between rounded-[22px] bg-surface px-6 font-medium shadow-[0_6px_20px_rgba(30,36,51,0.07)]"
      >
        朋友與邀請
        <span className="text-muted">→</span>
      </Link>
      <InstallCard />
      <SharingCard userId={userId} />
      <TierPackPicker />
      {userId && <AccountCard userId={userId} />}
      <Button variant="secondary" className="mt-6 w-full" onClick={signOut}>
        登出
      </Button>
      <p className="mt-6 flex justify-center gap-4 text-xs text-muted">
        <Link href="/privacy" className="underline">
          隱私權政策
        </Link>
        <Link href="/terms" className="underline">
          服務條款
        </Link>
      </p>
    </div>
  );
}
