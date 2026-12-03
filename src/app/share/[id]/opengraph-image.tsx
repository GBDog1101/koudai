import { brandImage, listImage, OG_ALT, OG_SIZE } from "@/lib/og";
import { loadRanking, rankingTitle, rankOf } from "@/lib/sharedLinks";

// Picture under a pasted ranking link: title + top 3 with tier stamps.
// Shows only what the page itself shows to anyone with the link.
export const alt = OG_ALT;
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const rows = await loadRanking((await params).id);
  if (!rows?.length) return brandImage();
  const singleSub = rows.every((r) => r.subcategory_name === rows[0].subcategory_name);
  return listImage({
    title: rankingTitle(rows, true),
    subtitle: `${rows.length} 個地方 · 依評級排序`,
    total: rows.length,
    rows: rows.slice(0, 3).map((r) => ({
      name: r.place_name,
      detail: r.area,
      rank: rankOf(r, rows, singleSub),
      score: r.score,
    })),
  });
}
