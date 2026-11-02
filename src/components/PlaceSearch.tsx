"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { searchMapTiler, searchOurPlaces, type PlaceCandidate } from "@/lib/places";

// Search box: shows places already in 口袋, MapTiler results, and a "type it in yourself" option.
export default function PlaceSearch({ onPick }: { onPick: (p: PlaceCandidate) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceCandidate[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const [ours, remote] = await Promise.all([
          searchOurPlaces(createClient(), q),
          searchMapTiler(q, controller.signal).catch(() => []),
        ]);
        // Hide MapTiler results we already have in our database.
        const known = new Set(ours.map((p) => p.source_id).filter(Boolean));
        setResults([...ours, ...remote.filter((p) => !known.has(p.source_id))]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const manual: PlaceCandidate = {
    name: query.trim(),
    lat: null,
    lng: null,
    address: null,
    area: null,
    city: null,
    source: "manual",
    source_id: null,
  };

  return (
    <div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜尋地點名稱"
        aria-label="搜尋地點"
        className="min-h-12 w-full rounded-full border border-hairline bg-surface px-5 outline-none focus:border-ink"
      />
      {query.trim() && (
        <ul className="mt-2 overflow-hidden rounded-[22px] bg-surface shadow-[0_6px_20px_rgba(30,36,51,0.07)]">
          {results.map((p, i) => (
            <li key={p.id ?? p.source_id ?? i} className="border-b border-divider last:border-0">
              <button
                type="button"
                onClick={() => onPick(p)}
                className="flex min-h-14 w-full flex-col items-start justify-center px-5 py-2 text-left"
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-muted">
                  {p.id ? "已在口袋 · " : ""}
                  {p.address ?? p.area ?? ""}
                </span>
              </button>
            </li>
          ))}
          {searching && results.length === 0 && (
            <li className="px-5 py-3 text-sm text-muted">搜尋中…</li>
          )}
          <li>
            <button
              type="button"
              onClick={() => onPick(manual)}
              className="flex min-h-14 w-full items-center px-5 text-left text-sm font-medium text-accent"
            >
              自己新增「{query.trim()}」
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
