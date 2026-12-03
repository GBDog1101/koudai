import { brandImage, listImage, OG_ALT, OG_SIZE } from "@/lib/og";
import { loadPublicList } from "@/lib/sharedLinks";

// Picture under a pasted 清單 link: title, whose list, the first 3 places.
export const alt = OG_ALT;
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const rows = await loadPublicList((await params).id);
  if (!rows) return brandImage();
  const places = rows.filter((r) => r.place_name);
  return listImage({
    title: rows[0].title,
    subtitle: `${rows[0].owner_name} 的清單 · ${places.length} 個地方`,
    total: places.length,
    rows: places.slice(0, 3).map((r, i) => ({
      name: r.place_name!,
      detail: r.area,
      rank: i + 1,
      score: r.owner_score === null ? null : Number(r.owner_score),
    })),
  });
}
