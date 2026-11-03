// A place the user is looking at on the map: one of their own, a friend's,
// a point of interest from the map data, a search result, or a custom long-press point.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./data";
import { lookupArea, type CategoryName, type MapPoi, type PlaceResult } from "./map";
import { ensurePlace, type PlaceCandidate } from "./places";

export type PlaceTarget = PlaceCandidate & {
  /** Our category, guessed from the map data (pre-fills the 記錄 sheet). */
  categoryName?: CategoryName | null;
  /** Extra words for guessing the 細項. */
  hint?: string;
  phone?: string | null;
  hours?: string | null;
};

export function targetFromPoi(poi: MapPoi): PlaceTarget {
  return {
    name: poi.name,
    lat: poi.lat,
    lng: poi.lng,
    address: null,
    area: null,
    city: null,
    source: poi.source,
    source_id: poi.providerId,
    categoryName: poi.categoryName,
  };
}

export function targetFromSearch(r: PlaceResult): PlaceTarget {
  return {
    name: r.name,
    lat: r.lat,
    lng: r.lng,
    address: r.address,
    area: r.area,
    city: r.city,
    source: r.source,
    source_id: r.providerId,
    categoryName: r.categoryName,
    hint: r.hint,
    phone: r.phone,
    hours: r.hours,
  };
}

/** Already in our database? Fill in its id (and saved area) so we can find rankings and 想去. */
export async function resolveTarget(supabase: SupabaseClient, t: PlaceTarget): Promise<PlaceTarget> {
  if (t.id || !t.source_id) return t;
  const { data } = await supabase
    .from("places")
    .select("id, area, city")
    .eq("source", t.source)
    .eq("source_id", t.source_id)
    .maybeSingle();
  return data ? { ...t, id: data.id, area: t.area ?? data.area, city: t.city ?? data.city } : t;
}

/** Save the place (looking up its neighborhood first if we don't know it). Returns the place id. */
export async function saveTarget(supabase: SupabaseClient, t: PlaceTarget): Promise<string> {
  if (t.id) return t.id;
  let { area, city } = t;
  if (!area && t.lat !== null && t.lng !== null) {
    const found = await lookupArea({ lat: t.lat, lng: t.lng });
    area = found.area;
    city = city ?? found.city;
  }
  return ensurePlace(supabase, { ...t, area, city });
}

const SUB_KEYWORDS: Record<string, RegExp> = {
  拉麵: /拉麵|拉面|ラーメン|ramen|一蘭|豚骨/i,
  韓式: /韓|korean|부/i,
  火鍋: /火鍋|鍋物|麻辣鍋|涮|hot ?pot|shabu/i,
  甜點: /甜點|豆花|冰|蛋糕|麵包|甜|dessert|ice_cream|bakery|cake|confectionery/i,
  小吃: /小吃|滷味|麵線|便當|餛飩|水餃|鍋貼|蚵仔|雞排|臭豆腐|飯糰/,
  甜點咖啡: /甜點|蛋糕|cake|dessert/i,
  手沖: /手沖|烘焙|roaster|pour/i,
  讀書友善: /讀書|自習|study/i,
  書店: /書店|書局|書房|books/i,
  古著: /古著|二手|vintage|second_hand/i,
  選物: /選物|雜貨|gift|select/i,
  自然: /公園|步道|山|河濱|濕地|park|viewpoint|trail/i,
  老街: /老街/,
  展覽: /博物館|美術館|藝術|藝廊|紀念館|展|museum|gallery|arts/i,
};

/** Best guess for the 細項 from the place's name and map tags, or null. */
export function guessSubcategory(category: Category, t: PlaceTarget): number | null {
  const text = `${t.name} ${t.hint ?? ""}`;
  const hit = category.subcategories.find((s) => SUB_KEYWORDS[s.name]?.test(text));
  return hit?.id ?? null;
}
