"use client";

import Link from "next/link";
import { useState } from "react";
import Sheet from "@/components/Sheet";
import { PlaceChips, PlaceDetails, usePlaceSummary } from "@/components/map/PlaceDetails";
import { TierBadge } from "@/components/TierBadge";
import { Button } from "@/components/ui";
import type { Category } from "@/lib/data";
import type { Visit } from "@/lib/details";
import { directionsUrl } from "@/lib/map";
import type { Lookup, MapLog } from "@/lib/mapData";
import type { PlaceTarget } from "@/lib/placeTarget";
import { overallRank } from "@/lib/ranking";

// The bottom sheet you get when tapping any place on the map.
export default function PlaceCard({
  target,
  lookup,
  categories,
  mine,
  friend,
  myRankings,
  isWant,
  onLog,
  onToggleWant,
  onRevisit,
  onRerank,
  onClose,
  myUserId,
  refreshKey,
  onEditVisit,
}: {
  target: PlaceTarget;
  lookup: Lookup;
  categories: Category[];
  /** Your ranking of this place, if you've logged it. */
  mine: MapLog | null;
  /** A friend's ranking (opened from the feed). */
  friend: MapLog | null;
  myRankings: MapLog[];
  isWant: boolean;
  onLog: () => void;
  onToggleWant: () => void;
  onRevisit: () => void;
  onRerank: () => void;
  onClose: () => void;
  myUserId: string;
  /** Changes whenever visits were saved, so the card reloads its details. */
  refreshKey: number;
  onEditVisit: (v: Visit) => void;
}) {
  const [showNav, setShowNav] = useState(false);
  const [copied, setCopied] = useState(false);
  const shown = mine ?? friend;
  const cat = shown
    ? lookup.categoryOfSub.get(shown.subcategory_id)
    : categories.find((c) => c.name === target.categoryName);
  const sub = shown ? lookup.sub.get(shown.subcategory_id) : undefined;
  const hasLocation = target.lat !== null && target.lng !== null;
  const summary = usePlaceSummary(target.id, refreshKey);

  const categoryLine = [target.area, cat ? (sub ? `${cat.name} › ${sub.name}` : cat.name) : null]
    .filter(Boolean)
    .join(" · ");

  async function copyAddress() {
    const text = target.address ?? `${target.name} ${target.area ?? ""}`.trim();
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Sheet label={target.name} onClose={onClose}>
      {categoryLine && (
        <p className="text-xs font-bold" style={{ color: cat?.color_text ?? "var(--color-muted)" }}>
          {categoryLine}
        </p>
      )}
      <div className="mt-1 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-2xl font-bold">{target.name}</h2>
          {target.hours && <p className="mt-1 text-xs text-muted">營業時間 {target.hours}</p>}
          {mine && cat && sub && (
            <p className="mt-1 text-sm text-muted">
              你的{sub.name}第{" "}
              {overallRank(
                mine,
                myRankings.filter((r) => r.subcategory_id === mine.subcategory_id),
              )}{" "}
              名
            </p>
          )}
          {!mine && friend && sub && (
            <p className="mt-1 text-sm text-muted">
              {friend.ownerName} 的{sub.name}評級
            </p>
          )}
        </div>
        {shown && cat && <TierBadge tier={shown.tier} size={56} />}
      </div>

      <PlaceChips summary={summary} />
      {shown?.note && <p className="mt-3 text-sm">「{shown.note}」</p>}

      {/* 導航 / 電話 */}
      <div className="mt-4 flex gap-2">
        {hasLocation && (
          <Button variant="secondary" className="min-h-11 px-5 text-sm" onClick={() => setShowNav(!showNav)}>
            導航
          </Button>
        )}
        {target.phone && (
          <a
            href={`tel:${target.phone.replace(/\s/g, "")}`}
            className="flex min-h-11 items-center rounded-full border border-hairline bg-surface px-5 text-sm font-bold"
          >
            電話
          </a>
        )}
      </div>
      {showNav && hasLocation && (
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <a
            href={directionsUrl(target.lat!, target.lng!, "apple")}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center rounded-full bg-bg px-4"
          >
            Apple 地圖
          </a>
          <a
            href={directionsUrl(target.lat!, target.lng!, "google")}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center rounded-full bg-bg px-4"
          >
            Google 地圖
          </a>
          <button onClick={copyAddress} className="min-h-11 rounded-full bg-bg px-4">
            {copied ? "已複製" : "複製地址"}
          </button>
        </div>
      )}

      {/* Main actions */}
      {mine && cat && sub ? (
        <>
          <div className="mt-5 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={onRevisit}>
              又去了一次
            </Button>
            <Link
              href={`/pocket?tab=rank&cat=${cat.id}&sub=${sub.id}`}
              className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-white"
            >
              看{sub.name}排名
            </Link>
          </div>
          <button onClick={onRerank} className="mx-auto mt-3 block min-h-11 text-sm text-muted underline">
            重新排名
          </button>
        </>
      ) : (
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={onLog}>
            {friend ? "我也去過" : "我去過,記錄"}
          </Button>
          <Button
            variant={isWant ? "primary" : "secondary"}
            aria-pressed={isWant}
            onClick={onToggleWant}
            className={isWant ? "" : "px-6"}
          >
            {isWant ? "已想去" : "想去"}
          </Button>
        </div>
      )}

      {target.id && (
        <PlaceDetails
          placeId={target.id}
          myUserId={myUserId}
          summary={summary}
          refreshKey={refreshKey}
          tint={cat?.color_tint ?? "#F0F1EC"}
          onEditVisit={onEditVisit}
        />
      )}
    </Sheet>
  );
}
