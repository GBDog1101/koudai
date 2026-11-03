// Which MapTiler (OpenMapTiles) points of interest we show, and which of our categories they belong to.
// We only show types that fit 口袋's four categories; everything else (banks, parking, gas stations,
// convenience stores, clinics, bus stops…) is simply never shown.
import type { CategoryName } from "../types";

/** "class" or "class/subclass" → our category. Subclass rules win over class rules. */
const RULES: Record<string, CategoryName> = {
  // 美食
  restaurant: "美食",
  fast_food: "美食",
  bakery: "美食",
  ice_cream: "美食",
  "grocery/deli": "美食",
  "shop/confectionery": "美食",
  "shop/chocolate": "美食",
  // 咖啡廳
  cafe: "咖啡廳",
  "shop/coffee": "咖啡廳",
  // 商店
  "library/books": "商店",
  clothing_store: "商店",
  "shop/gift": "商店",
  "shop/second_hand": "商店",
  "shop/stationery": "商店",
  "shop/florist": "商店",
  "shop/interior_decoration": "商店",
  "shop/jewelry": "商店",
  "shop/toys": "商店",
  "shop/fabric": "商店",
  "shop/photo": "商店",
  "music/music": "商店",
  // 景點
  "attraction/attraction": "景點",
  "attraction/viewpoint": "景點",
  museum: "景點",
  "art_gallery/gallery": "景點",
  "art_gallery/arts_centre": "景點",
  theatre: "景點",
  zoo: "景點",
  castle: "景點",
  "park/park": "景點",
};

/** Chains we hide even though their type fits. Matched anywhere in the name. Add more any time. */
export const CHAIN_NAMES = [
  "7-Eleven", "7-ELEVEN", "全家", "萊爾富", "OK超商",
  "星巴克", "Starbucks", "路易莎", "Louisa", "85度C", "cama café", "伯朗咖啡", "丹堤", "怡客",
  "麥當勞", "McDonald", "肯德基", "KFC", "摩斯", "MOS Burger", "漢堡王", "Burger King", "Subway", "頂呱呱", "丹丹",
  "必勝客", "Pizza Hut", "達美樂", "拿坡里", "21世紀",
  "八方雲集", "四海遊龍", "麥味登", "美而美", "吉野家", "爭鮮", "壽司郎", "藏壽司", "大戶屋", "鬍鬚張",
  "Mister Donut", "胖老爹", "三商巧福",
  "清心福全", "50嵐", "COMEBUY", "迷客夏", "可不可", "大苑子", "茶湯會", "珍煮丹",
  "屈臣氏", "康是美", "寶雅", "大創", "Uniqlo", "UNIQLO", "H&M", "ZARA",
];

/** MapLibre expression: our category name for a poi feature, or "" if we don't show it. */
export function categoryExpression(): unknown {
  const subRules = Object.entries(RULES).filter(([k]) => k.includes("/"));
  const classRules = Object.entries(RULES).filter(([k]) => !k.includes("/"));
  const key = ["concat", ["get", "class"], "/", ["get", "subclass"]];
  return [
    "match",
    key,
    ...subRules.flatMap(([k, v]) => [k, v]),
    ["match", ["get", "class"], ...classRules.flatMap(([k, v]) => [k, v]), ""],
  ];
}

export function categoryFor(cls: string, subclass: string): CategoryName | null {
  return RULES[`${cls}/${subclass}`] ?? RULES[cls] ?? null;
}

export function isChain(name: string): boolean {
  return CHAIN_NAMES.some((c) => name.includes(c));
}
