import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { TierBadge } from "@/components/TierBadge";
import { Card } from "@/components/ui";
import { tierOf } from "@/lib/tiers";

// Read-only shared 清單. Anyone with the link can open it, even without an account.

interface Row {
  title: string;
  owner_name: string;
  place_name: string | null;
  area: string | null;
  category_name: string | null;
  color_ring: string | null;
  owner_score: number | null;
  sort_order: number | null;
}

async function loadList(id: string): Promise<Row[] | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data, error } = await supabase.rpc("get_public_list", { p_share: id });
  if (error || !data?.length) return null;
  return data as Row[];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const rows = await loadList((await params).id);
  if (!rows) return { title: "Pokodai 口袋" };
  return { title: `${rows[0].title} · ${rows[0].owner_name} 的口袋清單`, description: "不看陌生人的星星,看朋友的排名" };
}

export default async function PublicListPage({ params }: { params: Promise<{ id: string }> }) {
  const rows = await loadList((await params).id);
  if (!rows) {
    return (
      <main className="px-4 pt-16">
        <Card className="p-6 text-center">
          <p className="font-serif text-lg font-bold">這份清單不存在</p>
          <p className="mt-2 text-sm text-muted">可能已經停止分享,或連結不完整。</p>
        </Card>
      </main>
    );
  }
  const places = rows.filter((r) => r.place_name);

  return (
    <main className="px-4 pb-16 pt-8">
      <p className="font-serif text-lg font-bold text-muted">Pokodai 口袋</p>
      <h1 className="mt-2 font-serif text-2xl font-bold">{rows[0].title}</h1>
      <p className="mt-1 text-sm text-muted">
        {rows[0].owner_name} 的清單 · {places.length} 個地方
      </p>

      <Card className="mt-6 px-5">
        {places.length === 0 && <p className="py-5 text-center text-sm text-muted">還沒有地方。</p>}
        <ol>
          {places.map((r, i) => (
            <li key={i} className="flex items-center gap-4 border-b border-divider py-4 last:border-0">
              <span className="w-5 text-center font-serif font-bold text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-serif text-[17px] font-bold">{r.place_name}</p>
                <p className="truncate text-xs text-muted">{[r.area, r.category_name].filter(Boolean).join(" · ")}</p>
              </div>
              {r.owner_score !== null && <TierBadge tier={tierOf(Number(r.owner_score))} size={44} />}
            </li>
          ))}
        </ol>
      </Card>

      <Card className="mt-6 p-6 text-center">
        <p className="font-serif text-lg font-bold">做一份你自己的清單</p>
        <p className="mt-1 text-sm text-muted">不看陌生人的星星,看朋友的排名</p>
        <Link href="/login" className="mt-4 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-[15px] font-bold text-white">
          開始用口袋
        </Link>
      </Card>
    </main>
  );
}
