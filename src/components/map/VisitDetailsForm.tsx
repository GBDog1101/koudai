"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PhotoViewer } from "@/components/PhotoViewer";
import { Button, Chip } from "@/components/ui";
import {
  PRICE_BANDS,
  draftFrom,
  loadReference,
  saveDetails,
  type Attribute,
  type DetailsDraft,
  type Label,
  type Visit,
} from "@/lib/details";
import { loadFriendGraph, type Profile } from "@/lib/friends";
import { MAX_PHOTOS, deleteVisitPhoto, photoUrls, preparePhoto, uploadVisitPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";

const todayTW = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const yesterdayTW = () => new Date(Date.now() + 8 * 3600 * 1000 - 86400 * 1000).toISOString().slice(0, 10);

// Loaded once per page.
let referenceCache: Promise<{ labels: Label[]; attributes: Attribute[] }> | null = null;

/** 補充細節: everything optional about one visit. */
export default function VisitDetailsForm({
  visit,
  categoryId,
  onDone,
  onLater,
  laterLabel = "稍後再補",
}: {
  visit: Visit;
  /** Picks which attributes to offer (有插座, 排隊 30 分以上 …). */
  categoryId: number | null;
  onDone: () => void;
  onLater: () => void;
  laterLabel?: string;
}) {
  const [draft, setDraft] = useState<DetailsDraft>(() => draftFrom(visit));
  const [labels, setLabels] = useState<Label[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [dish, setDish] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Photos: ones already saved, ones to remove, and new ones picked now.
  const [savedUrls, setSavedUrls] = useState<Map<string, string>>(new Map());
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [newFiles, setNewFiles] = useState<{ file: File; preview: string }[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);

  useEffect(() => {
    const supabase = createClient();
    referenceCache ??= loadReference(supabase);
    referenceCache.then((r) => {
      setLabels(r.labels);
      setAttributes(r.attributes);
    });
    loadFriendGraph(supabase, visit.user_id).then((g) => setFriends(g.friends));
    photoUrls(supabase, visit.photos.map((p) => p.storage_path)).then(setSavedUrls);
  }, [visit]);

  // Free the preview images when leaving.
  const previews = useRef<string[]>([]);
  previews.current = newFiles.map((f) => f.preview);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const myAttributes = useMemo(
    () => attributes.filter((a) => a.category_id === categoryId),
    [attributes, categoryId],
  );
  const keptPhotos = visit.photos.filter((p) => !removed.has(p.id));
  const photoCount = keptPhotos.length + newFiles.length;
  // Everything currently shown in the photo row, in order, for the full-screen viewer.
  const shownPhotos = [
    ...keptPhotos.map((p) => savedUrls.get(p.storage_path)).filter((u): u is string => !!u),
    ...newFiles.map((f) => f.preview),
  ];

  const toggle = <K extends "label_ids" | "attribute_ids" | "companion_ids">(key: K, id: DetailsDraft[K][number]) =>
    setDraft((d) => {
      const list = d[key] as (typeof id)[];
      return { ...d, [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] };
    });

  function addDish() {
    const name = dish.trim().slice(0, 40);
    if (name && !draft.dishes.includes(name) && draft.dishes.length < 5) {
      setDraft({ ...draft, dishes: [...draft.dishes, name] });
    }
    setDish("");
  }

  function pickPhotos(list: FileList | null) {
    if (!list) return;
    const room = MAX_PHOTOS - photoCount;
    const picked = [...list].slice(0, room).map((file) => ({ file, preview: URL.createObjectURL(file) }));
    setNewFiles((f) => [...f, ...picked]);
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      await saveDetails(supabase, visit, draft);
      for (const p of visit.photos.filter((x) => removed.has(x.id))) {
        await deleteVisitPhoto(supabase, p.id, p.storage_path);
      }
      let order = keptPhotos.reduce((m, p) => Math.max(m, p.sort_order), -1) + 1;
      for (const { file } of newFiles) {
        const blob = await preparePhoto(file);
        await uploadVisitPhoto(supabase, visit.user_id, visit.id, blob, order++);
      }
      onDone();
    } catch (e) {
      setError("儲存失敗:" + (e as Error).message);
      setBusy(false);
    }
  }

  const day =
    draft.visited_on === todayTW() ? "today" : draft.visited_on === yesterdayTW() ? "yesterday" : "pick";

  return (
    <div>
      {viewing !== null && (
        <PhotoViewer urls={shownPhotos} start={viewing} onClose={() => setViewing(null)} />
      )}
      {/* 照片 */}
      <p className="section-label mb-2">照片 {photoCount > 0 && `${photoCount} / ${MAX_PHOTOS}`}</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {keptPhotos.map((p) => (
          <div key={p.id} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-bg">
            {savedUrls.get(p.storage_path) && (
              <button
                type="button"
                aria-label="放大照片"
                onClick={() => setViewing(shownPhotos.indexOf(savedUrls.get(p.storage_path)!))}
                className="h-full w-full"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={savedUrls.get(p.storage_path)} alt="" className="h-full w-full object-cover" />
              </button>
            )}
            <button
              onClick={() => setRemoved((r) => new Set(r).add(p.id))}
              aria-label="移除照片"
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/70 text-xs text-white"
            >
              ✕
            </button>
          </div>
        ))}
        {newFiles.map((f, i) => (
          <div key={f.preview} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-bg">
            <button
              type="button"
              aria-label="放大照片"
              onClick={() => setViewing(shownPhotos.indexOf(f.preview))}
              className="h-full w-full"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.preview} alt="" className="h-full w-full object-cover" />
            </button>
            <button
              onClick={() => setNewFiles((all) => all.filter((_, j) => j !== i))}
              aria-label="移除照片"
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/70 text-xs text-white"
            >
              ✕
            </button>
          </div>
        ))}
        {photoCount < MAX_PHOTOS && (
          <label className="flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-hairline text-muted">
            <span className="text-2xl leading-none">＋</span>
            <span className="mt-1 text-xs">加照片</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                pickPhotos(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>

      {/* 和誰去 */}
      {friends.length > 0 && (
        <>
          <p className="section-label mb-2 mt-5">和誰去</p>
          <div className="flex flex-wrap gap-2">
            {friends.map((f) => (
              <Chip key={f.id} selected={draft.companion_ids.includes(f.id)} onClick={() => toggle("companion_ids", f.id)}>
                {f.display_name}
              </Chip>
            ))}
          </div>
        </>
      )}

      {/* 造訪日期 */}
      <p className="section-label mb-2 mt-5">造訪日期</p>
      <div className="flex flex-wrap items-center gap-2">
        <Chip selected={day === "today"} onClick={() => setDraft({ ...draft, visited_on: todayTW() })}>今天</Chip>
        <Chip selected={day === "yesterday"} onClick={() => setDraft({ ...draft, visited_on: yesterdayTW() })}>昨天</Chip>
        <label
          className={`relative flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium ${
            day === "pick" ? "border-ink bg-ink text-white" : "border-hairline bg-surface"
          }`}
        >
          {day === "pick" ? draft.visited_on.replaceAll("-", "/") : "選擇日期"}
          <input
            type="date"
            value={draft.visited_on}
            max={todayTW()}
            onChange={(e) => e.target.value && setDraft({ ...draft, visited_on: e.target.value })}
            aria-label="選擇造訪日期"
            onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>

      {/* 標籤 */}
      <p className="section-label mb-2 mt-5">標籤</p>
      <div className="flex flex-wrap gap-2">
        {labels.map((l) => (
          <Chip key={l.id} selected={draft.label_ids.includes(l.id)} onClick={() => toggle("label_ids", l.id)}>
            {l.name}
          </Chip>
        ))}
      </div>

      {/* Category attributes */}
      {myAttributes.length > 0 && (
        <>
          <p className="section-label mb-2 mt-5">這裡</p>
          <div className="flex flex-wrap gap-2">
            {myAttributes.map((a) => (
              <Chip key={a.id} selected={draft.attribute_ids.includes(a.id)} onClick={() => toggle("attribute_ids", a.id)}>
                {a.name}
              </Chip>
            ))}
          </div>
        </>
      )}

      {/* 人均消費 */}
      <p className="section-label mb-2 mt-5">人均消費</p>
      <div className="flex flex-wrap gap-2">
        {PRICE_BANDS.map((p) => (
          <Chip
            key={p.id}
            selected={draft.price_band === p.id}
            onClick={() => setDraft({ ...draft, price_band: draft.price_band === p.id ? null : p.id })}
          >
            {p.label}
          </Chip>
        ))}
      </div>

      {/* 最愛餐點 */}
      <p className="section-label mb-2 mt-5">最愛餐點</p>
      {draft.dishes.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {draft.dishes.map((d) => (
            <button
              key={d}
              onClick={() => setDraft({ ...draft, dishes: draft.dishes.filter((x) => x !== d) })}
              aria-label={`移除 ${d}`}
              className="flex min-h-11 items-center gap-2 rounded-full bg-bg px-4 text-sm"
            >
              {d} <span className="text-muted">✕</span>
            </button>
          ))}
        </div>
      )}
      {draft.dishes.length < 5 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addDish();
          }}
          className="flex gap-2"
        >
          <input
            value={dish}
            onChange={(e) => setDish(e.target.value)}
            maxLength={40}
            placeholder="例如 豚骨拉麵"
            aria-label="最愛餐點"
            className="min-h-12 min-w-0 flex-1 rounded-full border border-hairline px-5 outline-none focus:border-ink"
          />
          <Button type="submit" variant="secondary" disabled={!dish.trim()}>
            加入
          </Button>
        </form>
      )}

      {/* Notes */}
      <label className="mt-5 block">
        <span className="section-label">筆記(朋友看得到)</span>
        <input
          value={draft.public_note}
          onChange={(e) => setDraft({ ...draft, public_note: e.target.value })}
          maxLength={140}
          placeholder="湯頭很濃,排隊值得"
          className="mt-2 min-h-12 w-full rounded-full border border-hairline px-5 outline-none focus:border-ink"
        />
      </label>
      <label className="mt-4 block">
        <span className="section-label">私人筆記(只有你看得到)</span>
        <textarea
          value={draft.private_note}
          onChange={(e) => setDraft({ ...draft, private_note: e.target.value })}
          maxLength={1000}
          rows={2}
          placeholder="下次想試試看的、只給自己看的"
          className="mt-2 w-full rounded-[22px] border border-hairline px-5 py-3 outline-none focus:border-ink"
        />
      </label>

      <div className="mt-5 flex gap-2">
        <Button variant="secondary" onClick={onLater} disabled={busy}>
          {laterLabel}
        </Button>
        <Button className="flex-1" onClick={save} disabled={busy}>
          {busy ? (newFiles.length ? "上傳照片中…" : "儲存中…") : "完成"}
        </Button>
      </div>
      {error && <p className="mt-2 text-sm text-accent">{error}</p>}
    </div>
  );
}
