"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { setSaved } from "@/lib/saves";
import { createClient } from "@/lib/supabase/client";

/** Share or hide all of your places with friends at once. */
export function SharingCard({ userId }: { userId: string }) {
  const [total, setTotal] = useState<number | null>(null);
  const [shared, setShared] = useState(0);
  const [busy, setBusy] = useState(false);

  async function count() {
    const { data } = await createClient().from("rankings").select("visibility").eq("user_id", userId);
    setTotal(data?.length ?? 0);
    setShared((data ?? []).filter((l) => l.visibility === "friends").length);
  }

  useEffect(() => {
    if (userId) count();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function setAll(visibility: "friends" | "private") {
    const msg =
      visibility === "friends" ? "讓互相追蹤的朋友看到你所有的地方?" : "把你所有的地方都改回只有自己看得到?";
    if (!confirm(msg)) return;
    setBusy(true);
    await createClient().from("rankings").update({ visibility }).eq("user_id", userId);
    await count();
    setBusy(false);
  }

  if (total === null || total === 0) return null;

  return (
    <Card className="mt-6 p-6">
      <p className="section-label mb-2">朋友可見</p>
      <p className="text-sm">
        你記錄的 {total} 個地方中,<b>{shared}</b> 個朋友看得到。
      </p>
      <p className="mt-1 text-xs text-muted">只有互相追蹤的朋友看得到,陌生人永遠看不到。</p>
      <div className="mt-4 flex gap-2">
        <Button className="flex-1" disabled={busy || shared === total} onClick={() => setAll("friends")}>
          全部分享
        </Button>
        <Button variant="secondary" disabled={busy || shared === 0} onClick={() => setAll("private")}>
          全部私人
        </Button>
      </div>
    </Card>
  );
}

interface SavedPlace {
  place_id: string;
  place: { name: string; area: string | null };
}

/** 想去: places saved from friends' feed with 存到口袋. Returns null while loading. */
export function useSavedPlaces() {
  const [items, setItems] = useState<SavedPlace[] | null>(null);

  useEffect(() => {
    createClient()
      .from("want_to_go")
      .select("place_id, place:places(name, area)")
      .order("created_at", { ascending: false })
      .then(({ data }) => setItems((data ?? []) as unknown as SavedPlace[]));
  }, []);

  async function remove(placeId: string) {
    setItems((all) => all?.filter((i) => i.place_id !== placeId) ?? null);
    await setSaved(createClient(), placeId, false);
  }

  return { items, remove };
}

export function SavedList({ items, onRemove }: { items: SavedPlace[]; onRemove: (placeId: string) => void }) {
  if (items.length === 0) {
    return (
      <Card className="p-6 text-center">
        <p className="font-serif text-lg font-bold">還沒有想去的地方</p>
        <p className="mt-2 text-sm text-muted">在朋友的動態按「存到口袋」,地方就會出現在這裡。</p>
      </Card>
    );
  }
  return (
    <Card className="px-5">
      {items.map((i) => (
        <div key={i.place_id} className="flex items-center gap-3 border-b border-divider py-3 last:border-0">
          <Link href={`/map?place=${i.place_id}`} className="min-w-0 flex-1">
            <p className="truncate font-serif text-[17px] font-bold">{i.place.name}</p>
            {i.place.area && <p className="text-xs text-muted">{i.place.area}</p>}
          </Link>
          <Link
            href={`/map?place=${i.place_id}&record=1`}
            className="flex min-h-10 items-center rounded-full bg-ink px-4 text-sm font-bold text-white"
          >
            去過了
          </Link>
          <button
            onClick={() => onRemove(i.place_id)}
            aria-label={`從想去移除 ${i.place.name}`}
            className="min-h-11 min-w-11 text-muted"
          >
            ✕
          </button>
        </div>
      ))}
    </Card>
  );
}
