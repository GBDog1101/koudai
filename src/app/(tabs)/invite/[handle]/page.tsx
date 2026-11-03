"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { Button, Card } from "@/components/ui";
import { findByHandle, follow, loadFriendGraph, type Profile } from "@/lib/friends";
import { createClient } from "@/lib/supabase/client";

// Opened from a friend's invite link: /invite/<handle>
export default function InvitePage() {
  const { handle } = useParams<{ handle: string }>();
  const [them, setThem] = useState<Profile | null | undefined>(undefined);
  const [me, setMe] = useState("");
  const [status, setStatus] = useState<"none" | "waiting" | "friends">("none");

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      const myId = data.user?.id ?? "";
      setMe(myId);
      const profile = await findByHandle(supabase, decodeURIComponent(handle));
      setThem(profile);
      if (profile && myId) {
        const graph = await loadFriendGraph(supabase, myId);
        if (graph.friends.some((f) => f.id === profile.id)) setStatus("friends");
        else if (graph.following.has(profile.id)) setStatus("waiting");
      }
    })();
  }, [handle]);

  async function doFollow() {
    if (!them) return;
    await follow(createClient(), me, them.id);
    const graph = await loadFriendGraph(createClient(), me);
    setStatus(graph.friends.some((f) => f.id === them.id) ? "friends" : "waiting");
  }

  if (them === undefined) return <p className="text-muted">載入中…</p>;
  if (!them) {
    return (
      <Card className="mt-10 p-6 text-center">
        <p className="font-serif text-lg font-bold">找不到這個帳號</p>
        <p className="mt-2 text-sm text-muted">連結可能打錯了,或對方改了帳號名稱。</p>
      </Card>
    );
  }

  return (
    <Card className="mt-10 flex flex-col items-center p-8 text-center">
      <Avatar name={them.display_name} size={72} />
      <p className="mt-4 font-serif text-2xl font-bold">{them.display_name}</p>
      <p className="text-sm text-muted">@{them.handle}</p>

      {them.id === me ? (
        <p className="mt-6 text-sm text-muted">這是你自己的邀請連結。傳給朋友吧!</p>
      ) : status === "friends" ? (
        <>
          <p className="mt-6 text-sm">你們已經是朋友了。</p>
          <Link href="/feed" className="mt-4 font-bold">
            看朋友動態 →
          </Link>
        </>
      ) : status === "waiting" ? (
        <p className="mt-6 text-sm text-muted">已追蹤。等對方回追後,你們就能看到彼此分享的地方。</p>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted">追蹤對方,互相追蹤後就能看到彼此的排名。</p>
          <Button className="mt-4 w-full" onClick={doFollow}>
            追蹤 {them.display_name}
          </Button>
        </>
      )}
    </Card>
  );
}
