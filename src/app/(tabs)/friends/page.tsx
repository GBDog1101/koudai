"use client";

import { useCallback, useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { ReportSheet } from "@/components/ReportSheet";
import { Button, Card } from "@/components/ui";
import {
  findByHandle,
  follow,
  loadFriendGraph,
  unfollow,
  type FriendGraph,
  type Profile,
} from "@/lib/friends";
import { createClient } from "@/lib/supabase/client";

export default function FriendsPage() {
  const [me, setMe] = useState<Profile | null>(null);
  const [graph, setGraph] = useState<FriendGraph | null>(null);
  const [handle, setHandle] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  // L4 檢舉 a person (their name or @handle).
  const [reporting, setReporting] = useState<Profile | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const reportButton = (p: Profile) => (
    <button
      onClick={() => setReporting(p)}
      disabled={reported.has(p.id)}
      className="min-h-11 px-2 text-sm text-muted"
    >
      {reported.has(p.id) ? "已檢舉" : "檢舉"}
    </button>
  );

  const reload = useCallback(async (myId: string) => {
    setGraph(await loadFriendGraph(createClient(), myId));
  }, []);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("id, display_name, handle")
        .eq("id", data.user.id)
        .single();
      setMe(profile as Profile);
      await reload(data.user.id);
    })();
  }, [reload]);

  async function followHandle(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    setMessage("");
    const supabase = createClient();
    const them = await findByHandle(supabase, handle);
    if (!them) return setMessage(`找不到 @${handle.replace(/^@/, "")}`);
    if (them.id === me.id) return setMessage("這是你自己 :)");
    await follow(supabase, me.id, them.id);
    setHandle("");
    setMessage(`已追蹤 ${them.display_name}。對方也追蹤你之後,你們就能看到彼此的地方。`);
    await reload(me.id);
  }

  async function act(them: Profile, action: "follow" | "unfollow") {
    if (!me) return;
    if (action === "unfollow" && !confirm(`不再追蹤 ${them.display_name}?`)) return;
    const supabase = createClient();
    if (action === "follow") await follow(supabase, me.id, them.id);
    else await unfollow(supabase, me.id, them.id);
    await reload(me.id);
  }

  const inviteLink = me && typeof window !== "undefined" ? `${window.location.origin}/invite/${me.handle}` : "";

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Pokodai 口袋", text: `來口袋追蹤我 @${me?.handle}`, url: inviteLink });
        return;
      } catch {
        // cancelled — fall through to copy
      }
    }
    await navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!me || !graph) return <p className="text-muted">載入中…</p>;

  return (
    <div>
      <h1 className="mb-6 font-serif text-2xl font-bold">朋友</h1>

      <Card className="mb-6 p-5">
        <p className="section-label mb-2">邀請朋友</p>
        <p className="text-sm text-muted">
          你的帳號是 <b className="text-ink">@{me.handle}</b>。把連結傳給朋友,對方打開就能追蹤你。
        </p>
        <Button className="mt-4 w-full" onClick={share}>
          {copied ? "已複製連結" : "分享邀請連結"}
        </Button>
      </Card>

      <Card className="mb-6 p-5">
        <p className="section-label mb-3">用帳號追蹤</p>
        <form onSubmit={followHandle} className="flex gap-2">
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="@帳號"
            aria-label="朋友的帳號"
            autoCapitalize="none"
            autoCorrect="off"
            className="min-h-12 min-w-0 flex-1 rounded-full border border-hairline px-5 outline-none focus:border-ink"
          />
          <Button type="submit" disabled={!handle.trim()}>
            追蹤
          </Button>
        </form>
        {message && <p className="mt-3 text-sm text-muted">{message}</p>}
      </Card>

      {graph.requests.length > 0 && (
        <Section title="追蹤了你">
          {graph.requests.map((p) => (
            <Row key={p.id} p={p}>
              {reportButton(p)}
              <Button className="min-h-10 px-4 text-sm" onClick={() => act(p, "follow")}>
                回追
              </Button>
            </Row>
          ))}
        </Section>
      )}

      <Section title={`朋友 ${graph.friends.length}`}>
        {graph.friends.length === 0 && (
          <p className="py-4 text-sm text-muted">還沒有朋友。互相追蹤之後就會出現在這裡。</p>
        )}
        {graph.friends.map((p) => (
          <Row key={p.id} p={p}>
            {reportButton(p)}
            <button onClick={() => act(p, "unfollow")} className="min-h-11 px-2 text-sm text-muted">
              取消追蹤
            </button>
          </Row>
        ))}
      </Section>

      {graph.waiting.length > 0 && (
        <Section title="等對方回追">
          {graph.waiting.map((p) => (
            <Row key={p.id} p={p}>
              <button onClick={() => act(p, "unfollow")} className="min-h-11 px-2 text-sm text-muted">
                取消
              </button>
            </Row>
          ))}
        </Section>
      )}
      {reporting && (
        <ReportSheet
          kind="profile"
          targetId={reporting.id}
          who={reporting.display_name}
          onReported={() => setReported((r) => new Set(r).add(reporting.id))}
          onClose={() => setReporting(null)}
        />
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <p className="section-label mb-3">{title}</p>
      <Card className="px-5">{children}</Card>
    </section>
  );
}

function Row({ p, children }: { p: Profile; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-divider py-3 last:border-0">
      <Avatar name={p.display_name} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{p.display_name}</p>
        <p className="truncate text-xs text-muted">@{p.handle}</p>
      </div>
      {children}
    </div>
  );
}
