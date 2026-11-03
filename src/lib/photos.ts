// Visit photos: shrink in the browser, upload to Supabase Storage, show with short-lived links.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newId } from "./data";

export const PHOTO_BUCKET = "visit-photos";
export const MAX_PHOTOS = 10;
const MAX_SIDE = 1600;

/**
 * Resize to at most 1600px on the long side and re-encode as JPEG.
 * Redrawing the picture onto a canvas drops all hidden metadata (EXIF),
 * including the GPS location phones put in photos.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("無法處理這張照片"))), "image/jpeg", 0.85),
  );
}

/** Upload one prepared photo and record it on the visit. */
export async function uploadVisitPhoto(
  supabase: SupabaseClient,
  userId: string,
  visitId: string,
  photo: Blob,
  sortOrder: number,
) {
  const path = `${userId}/${visitId}/${newId()}.jpg`;
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, photo, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  const { error: rowError } = await supabase
    .from("visit_photos")
    .insert({ visit_id: visitId, storage_path: path, sort_order: sortOrder });
  if (rowError) {
    await supabase.storage.from(PHOTO_BUCKET).remove([path]);
    throw rowError;
  }
}

export async function deleteVisitPhoto(supabase: SupabaseClient, photoId: string, path: string) {
  await supabase.from("visit_photos").delete().eq("id", photoId);
  await supabase.storage.from(PHOTO_BUCKET).remove([path]);
}

/** Viewable links for photos (they expire after an hour; the bucket itself is private). */
export async function photoUrls(supabase: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
  const urls = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  return urls;
}
