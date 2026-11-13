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

// Keywords per 細項, checked in this order: specific ones first, so 牛肉麵 wins over 麵食
// and 豆花 over 甜點. Only 細項 that exist in the chosen category are considered.
const SUB_KEYWORDS: [string, RegExp][] = [
  ["牛肉麵", /牛肉麵|牛肉面/],
  ["滷肉飯", /滷肉飯|魯肉飯|肉燥飯/],
  ["小籠包", /小籠包|湯包|鼎泰豐/],
  ["鍋貼水餃", /鍋貼|水餃|餃子|dumpling/i],
  ["鹹酥雞", /鹹酥雞|鹽酥雞|雞排/],
  ["拉麵", /拉麵|拉面|ラーメン|ramen|一蘭|豚骨|沾麵/i],
  ["壽司", /壽司|すし|sushi/i],
  ["丼飯", /丼/],
  ["居酒屋", /居酒屋|串燒|izakaya/i],
  ["燒肉", /燒肉|yakiniku|bbq/i],
  ["燒烤", /燒烤|烤肉|grill/i],
  ["吃到飽", /吃到飽|buffet/i],
  ["火鍋", /火鍋|鍋物|麻辣鍋|涮|hot ?pot|shabu/i],
  ["韓式", /韓|korean|부/i],
  ["泰式", /泰式|泰國|thai/i],
  ["越南", /越南|河粉|pho|vietnam/i],
  ["港式", /港式|茶餐廳|燒臘|點心|dim ?sum|hong ?kong/i],
  ["川菜", /川菜|四川|麻辣/],
  ["印度", /印度|india/i],
  ["咖哩", /咖哩|curry/i],
  ["義式", /義式|義大利|pasta|italian|trattoria/i],
  ["披薩", /披薩|pizza/i],
  ["漢堡", /漢堡|burger/i],
  ["牛排", /牛排|steak/i],
  ["美式", /美式|american|diner/i],
  ["日式", /日式|日本|定食|japanese/i],
  ["早午餐", /早午餐|brunch/i],
  ["早餐店", /早餐|蛋餅|美而美|breakfast/i],
  ["便當", /便當|bento/i],
  ["熱炒", /熱炒|快炒|海產/],
  ["海鮮", /海鮮|seafood/i],
  ["台菜", /台菜|臺菜|辦桌/],
  ["素食", /素食|蔬食|vegetarian|vegan/i],
  ["豆花", /豆花/],
  ["冰品", /冰|雪花|ice_cream|gelato/i],
  ["手搖飲", /茶飲|手搖|珍奶|珍珠奶茶|bubble ?tea/i],
  ["酒吧", /酒吧|bar\b|pub|brew/i],
  ["麵包", /麵包|烘焙坊|bakery/i],
  ["甜點", /甜點|蛋糕|甜|dessert|cake|confectionery/i],
  ["麵食", /麵|面館|noodle/i],
  ["小吃", /小吃|滷味|麵線|餛飩|蚵仔|臭豆腐|飯糰/],
  ["甜點咖啡", /甜點|蛋糕|cake|dessert/i],
  ["手沖", /手沖|pour/i],
  ["精品咖啡", /烘焙|roaster|specialty/i],
  ["茶館", /茶館|茶屋|茶室|tea/i],
  ["酒咖", /酒|bar/i],
  ["讀書友善", /讀書|自習|study/i],
  ["書店", /書店|書局|書房|books/i],
  ["古著", /古著|二手|vintage|second_hand/i],
  ["文具", /文具|stationery/i],
  ["唱片", /唱片|黑膠|record|vinyl/i],
  ["植物", /植物|花店|florist|plant/i],
  ["香氛", /香氛|香水|perfume/i],
  ["玩具公仔", /玩具|公仔|toy/i],
  ["服飾", /服飾|clothes|fashion/i],
  ["市集", /市集|market/i],
  ["選物", /選物|雜貨|gift|select/i],
  ["夜市", /夜市/],
  ["老街", /老街/],
  ["市場", /市場|marketplace/i],
  ["寺廟", /寺|廟|宮|temple|shrine/i],
  ["溫泉", /溫泉|湯屋|hot ?spring/i],
  ["海邊", /海灘|海邊|沙灘|海岸|beach/i],
  ["步道", /步道|登山|trail/i],
  ["觀景台", /觀景|展望|viewpoint/i],
  ["博物館", /博物館|紀念館|museum/i],
  ["展覽", /美術館|藝術|藝廊|展|gallery|arts/i],
  ["公園", /公園|park/i],
  ["自然", /山|河濱|濕地|森林|瀑布|nature/i],
];

/** Best guess for the 細項 from the place's name and map tags, or null. */
export function guessSubcategory(category: Category, t: PlaceTarget): number | null {
  const text = `${t.name} ${t.hint ?? ""}`;
  for (const [name, re] of SUB_KEYWORDS) {
    if (!re.test(text)) continue;
    const hit = category.subcategories.find((s) => s.name === name);
    if (hit) return hit.id;
  }
  return null;
}
