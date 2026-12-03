import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { TierBadge } from "@/components/TierBadge";
import { Card } from "@/components/ui";
import { tierOf } from "@/lib/tiers";

// Read-only shared list. Anyone with the link can open it, even without an account.
// The database function get_shared_list only returns the one list this link covers.

interface Row {
  owner_name: string;
  category_name: string;
  subcategory_name: string;
  color_ring: string;
  color_text: string;
  place_name: string;
  area: string | null;
  score: number;
  rank_position: number;
  note: string | null;
}

function anonClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

async function loadList(id: string): Promise<Row[] | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await anonClient().rpc("get_shared_list", { p_id: id });
  if (error) return null;
  return (data as Row[]).map((r) => ({ ...r, score: Number(r.score) }));
}

/** Owner's name if this link exists (it may have no 朋友可見 places yet), else null. */
async function linkOwner(id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await anonClient().rpc("shared_list_owner", { p_id: id });
  return typeof data === "string" ? data : null;
}

function titleFor(rows: Row[], single: boolean) {
  const first = rows[0];
  const sameSub = rows.every((r) => r.subcategory_name === first.subcategory_name);
  const sameCat = rows.every((r) => r.category_name === first.category_name);
  const what = single && sameSub ? first.subcategory_name : sameCat ? first.category_name : "口袋名單";
  return `${first.owner_name} 的${what}排名`;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const rows = await loadList((await params).id);
  if (!rows?.length) return { title: "Pokodai 口袋" };
  return { title: `${titleFor(rows, true)} · Pokodai 口袋`, description: "不看陌生人的星星,看朋友的排名" };
}

export default async function SharedListPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const rows = await loadList(id);

  if (!rows || rows.length === 0) {
    const owner = rows ? await linkOwner(id) : null;
    return (
      <main className="px-4 pt-16">
        <Card className="p-6 text-center">
          {owner ? (
            <>
              <p className="font-serif text-lg font-bold">{owner} 的清單目前沒有公開的地方</p>
              <p className="mt-2 text-sm text-muted">等對方把地方設成朋友可見,這裡就會出現。</p>
            </>
          ) : (
            <>
              <p className="font-serif text-lg font-bold">這份清單不存在</p>
              <p className="mt-2 text-sm text-muted">可能已經停止分享,或連結不完整。</p>
            </>
          )}
        </Card>
      </main>
    );
  }

  const singleSub = rows.every((r) => r.subcategory_name === rows[0].subcategory_name);
  const singleCat = rows.every((r) => r.category_name === rows[0].category_name);

  return (
    <main className="px-4 pb-16 pt-8">
      <p className="font-serif text-lg font-bold text-muted">Pokodai 口袋</p>
      <h1 className="mt-2 font-serif text-2xl font-bold">{titleFor(rows, true)}</h1>
      <p className="mt-1 text-sm text-muted">{rows.length} 個地方 · 依評級排序</p>

      <Card className="mt-6 px-5">
        <ol>
          {rows.map((r, i) => {
            // Ties share a number: 1, 2, 2, 4
            const rank = singleSub ? r.rank_position : 1 + rows.filter((o) => o.score > r.score).length;
            return (
              <li key={i} className="border-b border-divider py-4 last:border-0">
                <div className="flex items-center gap-4">
                  <span
                    className="w-6 text-center font-serif text-lg font-bold"
                    style={{ color: rank === 1 ? r.color_text : "var(--color-muted)" }}
                  >
                    {rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-[17px] font-bold">{r.place_name}</p>
                    <p className="truncate text-xs text-muted">
                      {[r.area, singleCat ? r.subcategory_name : `${r.category_name} › ${r.subcategory_name}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <TierBadge tier={tierOf(r.score)} size={44} />
                </div>
                {r.note && <p className="ml-10 mt-2 text-sm text-muted">「{r.note}」</p>}
              </li>
            );
          })}
        </ol>
      </Card>

      <Card className="mt-6 p-6 text-center">
        <p className="font-serif text-lg font-bold">做一份你自己的排名</p>
        <p className="mt-1 text-sm text-muted">不看陌生人的星星,看朋友的排名</p>
        <Link
          href="/login"
          className="mt-4 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-[15px] font-bold text-white"
        >
          開始用口袋
        </Link>
      </Card>
    </main>
  );
}
