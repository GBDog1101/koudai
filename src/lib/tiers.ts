// How tiers look: colors, and the words shown for them (a "label pack" the user can switch in 我的).
// The database always stores S/A/B/C/D; only the words on screen change.
import type { Tier } from "./ranking";

export { TIERS, tierOf, type Tier } from "./ranking";

/** Stamp colors. White text on the dark ones has contrast ≥ 4.5:1; D is a quiet light stamp. */
export const TIER_COLORS: Record<Tier, { bg: string; fg: string; border: string }> = {
  S: { bg: "#B8452A", fg: "#FFFFFF", border: "#B8452A" },
  A: { bg: "#9C5F12", fg: "#FFFFFF", border: "#9C5F12" },
  B: { bg: "#2E6E4E", fg: "#FFFFFF", border: "#2E6E4E" },
  C: { bg: "#5C6270", fg: "#FFFFFF", border: "#5C6270" },
  D: { bg: "#ECEDE8", fg: "#5C6270", border: "#DCDED6" },
};

/** Short description under each tier in the 記錄 sheet. */
export const TIER_HINTS: Record<Tier, string> = {
  S: "一定要去",
  A: "很推",
  B: "不錯",
  C: "普通",
  D: "不推",
};

export type TierPack = "classic" | "meme";

export const TIER_PACKS: Record<TierPack, { name: string; labels: Record<Tier, string> }> = {
  classic: { name: "S / A / B / C / D", labels: { S: "S", A: "A", B: "B", C: "C", D: "D" } },
  meme: { name: "夯 / 頂級 / 人上人 / NPC / 拉完了", labels: { S: "夯", A: "頂級", B: "人上人", C: "NPC", D: "拉完了" } },
};

const KEY = "koudai_tier_pack";
const EVENT = "koudai:tier-pack";

export function storedTierPack(): TierPack {
  try {
    return localStorage.getItem(KEY) === "meme" ? "meme" : "classic";
  } catch {
    return "classic";
  }
}

export function setTierPack(pack: TierPack) {
  try {
    localStorage.setItem(KEY, pack);
  } catch {
    // storage unavailable — the choice lasts until reload
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: pack }));
}

/** Listen for label-pack changes (from 我的, or another tab). Returns an unsubscribe function. */
export function onTierPackChange(cb: (pack: TierPack) => void): () => void {
  const fromEvent = (e: Event) => cb((e as CustomEvent<TierPack>).detail);
  const fromStorage = (e: StorageEvent) => e.key === KEY && cb(storedTierPack());
  window.addEventListener(EVENT, fromEvent);
  window.addEventListener("storage", fromStorage);
  return () => {
    window.removeEventListener(EVENT, fromEvent);
    window.removeEventListener("storage", fromStorage);
  };
}

/** "S 級" for the classic pack, 「夯」 for the meme pack — for sentences and share text. */
export function tierPhrase(tier: Tier, pack: TierPack): string {
  return pack === "classic" ? `${tier} 級` : `「${TIER_PACKS.meme.labels[tier]}」`;
}
