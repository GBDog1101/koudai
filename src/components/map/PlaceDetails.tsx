"use client";

import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import { MUST_LOOK, MustSkipLines, SKIP_LOOK } from "@/components/MustSkip";
import { RemoveTagSheet } from "@/components/RemoveTagSheet";
import { ReportSheet } from "@/components/ReportSheet";
import { PhotoViewer } from "@/components/PhotoViewer";
import {
  loadPlaceSummary,
  loadReference,
  loadVisitsForPlace,
  priceLabel,
  type Label,
  type PlaceSummary,
  type Visit,
} from "@/lib/details";
import { loadProfiles, type Profile } from "@/lib/friends";
import { photoUrls } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";

/** Small chips under the place name: 人均, top attributes, top labels (from everyone, counts only). */
export function PlaceChips({ summary }: { summary: PlaceSummary | null }) {
  if (!summary) return null;
  const chips = [
    priceLabel(summary.price_band) ? `人均 ${priceLabel(summary.price_band)}` : null,
    ...summary.attributes.slice(0, 3).map((a) => a.name),
    ...summary.labels.slice(0, 2).map((l) => l.name),
  ].filter(Boolean) as string[];
  if (chips.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <span key={c} className="rounded-full bg-bg px-3 py-1 text-xs font-medium text-muted">
          {c}
        </span>
      ))}
    </div>
  );
}

export function usePlaceSummary(placeId: string | undefined, refreshKey: number) {
  const [summary, setSummary] = useState<PlaceSummary | null>(null);
  useEffect(() => {
    if (!placeId) return setSummary(null);
    loadPlaceSummary(createClient(), placeId).then(setSummary);
  }, [placeId, refreshKey]);
  return summary;
}

/** Further down the place card: your visits, friends' notes, photos, popular dishes. */
export function PlaceDetails({
  placeId,
  myUserId,
  summary,
  refreshKey,
  tint,
  onEditVisit,
}: {
  placeId: string;
  myUserId: string;
  summary: PlaceSummary | null;
  refreshKey: number;
  tint: string;
  onEditVisit: (v: Visit) => void;
}) {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [labels, setLabels] = useState<Label[]>([]);
  const [viewer, setViewer] = useState<{ urls: string[]; start: number } | null>(null);
  const [removingTag, setRemovingTag] = useState<Visit | null>(null);
  const [reporting, setReporting] = useState<Visit | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const [list, ref] = await Promise.all([loadVisitsForPlace(supabase, placeId), loadReference(supabase)]);
      setVisits(list);
      setLabels(ref.labels);
      const ids = [...new Set(list.flatMap((v) => [v.user_id, ...v.companion_ids]))];
      setPeople(await loadProfiles(supabase, ids));
      setUrls(await photoUrls(supabase, list.flatMap((v) => v.photos.map((p) => p.storage_path))));
    })().catch(() => setVisits([]));
  }, [placeId, refreshKey]);

  if (!visits) return <p className="mt-6 text-sm text-muted">載入中…</p>;

  const mine = visits.filter((v) => v.user_id === myUserId);
  const friends = visits.filter(
    (v) =>
      v.user_id !== myUserId &&
      (v.public_note || v.photos.length || v.dishes.length || v.skips.length || v.companion_ids.includes(myUserId)),
  );
  const labelName = (id: number) => labels.find((l) => l.id === id)?.name;
  const name = (id: string) => people.get(id)?.display_name ?? "朋友";
  const nameOrYou = (id: string) => (id === myUserId ? "你" : name(id));

  const Photos = ({ v }: { v: Visit }) => {
    if (!v.photos.length) return null;
    const shown = v.photos.map((p) => urls.get(p.storage_path)).filter((u): u is string => !!u);
    return (
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {v.photos.map((p) => {
          const url = urls.get(p.storage_path);
          return (
            <button
              key={p.id}
              type="button"
              aria-label="放大照片"
              disabled={!url}
              onClick={() => url && setViewer({ urls: shown, start: shown.indexOf(url) })}
              className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl"
              style={{ background: tint }}
            >
              {url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="mt-6 border-t border-divider pt-5">
      {/* 大家必點 / 避雷 first: what to order (and skip) is the most useful thing on the card. */}
      {summary && (summary.dishes.length > 0 || (summary.skips?.length ?? 0) > 0) && (
        <section className="mb-6 flex flex-col gap-3">
          {summary.dishes.length > 0 && (
            <div>
              <p className="section-label mb-2">大家必點</p>
              <div className="flex flex-wrap gap-2">
                {summary.dishes.map((d) => (
                  <span
                    key={d.name}
                    className="rounded-full px-3 py-1.5 text-sm"
                    style={{ background: MUST_LOOK.bg, color: MUST_LOOK.fg }}
                  >
                    {d.name}
                    {d.users > 1 && <span className="opacity-70"> · {d.users}</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
          {(summary.skips?.length ?? 0) > 0 && (
            <div>
              <p className="section-label mb-2">避雷</p>
              <div className="flex flex-wrap gap-2">
                {summary.skips!.map((d) => (
                  <span
                    key={d.name}
                    className="rounded-full px-3 py-1.5 text-sm"
                    style={{ background: SKIP_LOOK.bg, color: SKIP_LOOK.fg }}
                  >
                    {d.name}
                    {d.users > 1 && <span className="opacity-70"> · {d.users}</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {mine.length > 0 && (
        <section>
          <p className="section-label mb-3">我的造訪 {mine.length}</p>
          <ol className="flex flex-col gap-4">
            {mine.map((v) => (
              <li key={v.id}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    {v.visited_on.replaceAll("-", "/")}
                    {v.companion_ids.length > 0 && (
                      <span className="font-normal text-muted"> · 和 {v.companion_ids.map(name).join("、")}</span>
                    )}
                  </p>
                  <button onClick={() => onEditVisit(v)} className="min-h-11 px-2 text-sm text-muted underline">
                    {v.public_note || v.photos.length || v.label_ids.length || v.dishes.length || v.skips.length
                      ? "編輯"
                      : "補充細節"}
                  </button>
                </div>
                {v.public_note && <p className="text-sm">「{v.public_note}」</p>}
                {v.private_note && (
                  <p className="mt-1 rounded-2xl bg-bg px-3 py-2 text-sm text-muted">
                    <span className="font-bold">私人</span> {v.private_note}
                  </p>
                )}
                <MustSkipLines must={v.dishes} skip={v.skips} className="mt-1" />
                {v.label_ids.length > 0 && (
                  <p className="mt-1 text-xs text-muted">{v.label_ids.map(labelName).filter(Boolean).join(" · ")}</p>
                )}
                <Photos v={v} />
              </li>
            ))}
          </ol>
        </section>
      )}

      {friends.length > 0 && (
        <section className="mt-6">
          <p className="section-label mb-3">朋友怎麼說</p>
          <ol className="flex flex-col gap-4">
            {friends.map((v) => (
              <li key={v.id} className="flex gap-3">
                <Avatar name={name(v.user_id)} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-start gap-2 text-sm">
                    <span className="min-w-0 flex-1">
                    <b>{name(v.user_id)}</b>
                    {v.companion_ids.length > 0 && (
                      <span className="text-muted"> 和 {v.companion_ids.map(nameOrYou).join("、")}</span>
                    )}
                    <span className="text-muted"> · {v.visited_on.replaceAll("-", "/")}</span>
                    </span>
                    <button
                      onClick={() => setReporting(v)}
                      disabled={reported.has(v.id)}
                      aria-label="檢舉這則紀錄"
                      className="shrink-0 px-1 leading-none text-muted"
                    >
                      {reported.has(v.id) ? <span className="text-xs">已檢舉</span> : "⋯"}
                    </button>
                  </p>
                  {v.companion_ids.includes(myUserId) && (
                    <button onClick={() => setRemovingTag(v)} className="min-h-9 text-xs text-muted underline">
                      移除我的標記
                    </button>
                  )}
                  {v.public_note && <p className="text-sm">「{v.public_note}」</p>}
                  <MustSkipLines must={v.dishes} skip={v.skips} className="mt-1" />
                  <Photos v={v} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {removingTag && (
        <RemoveTagSheet
          visitId={removingTag.id}
          me={myUserId}
          tagger={name(removingTag.user_id)}
          place="這個地方"
          onDone={() => {
            const id = removingTag.id;
            setVisits((all) =>
              all?.map((x) => (x.id === id ? { ...x, companion_ids: x.companion_ids.filter((c) => c !== myUserId) } : x)) ?? null,
            );
            setRemovingTag(null);
          }}
          onClose={() => setRemovingTag(null)}
        />
      )}
      {reporting && (
        <ReportSheet
          kind="visit"
          targetId={reporting.id}
          who={name(reporting.user_id)}
          onReported={() => setReported((r) => new Set(r).add(reporting.id))}
          onClose={() => setReporting(null)}
        />
      )}
      {viewer && <PhotoViewer urls={viewer.urls} start={viewer.start} onClose={() => setViewer(null)} />}
    </div>
  );
}
