/**
 * Ranking (tiers S / A / B / C / D). Pure functions only — no database, no React — so it is easy to test.
 *
 * How it works, in plain words:
 * 1. You put a place in a tier: S (best) … D. That is the whole ranking for most logs.
 * 2. Optionally you can sort it among your other places in the same 細項 + tier:
 *    we ask "which do you like more?" against the middle one, then keep halving the list
 *    (binary search) until we know where it goes. 「很難比,差不多」 makes a tie.
 *    Skip the sorting and the new place simply goes to the bottom of its tier.
 * 3. Every tier owns a hidden score range (S = 9.0–10, A = 7.5–8.9 …). Places in a tier are
 *    spread evenly across its range, so sorting by score always gives S above A above B, and
 *    friends' places can still be compared. The app shows the tier, not the number.
 *
 * Ties are stored as places sharing the same rank_position.
 * rank_position is counted inside each tier, "competition style": 1, 2, 2, 4 …
 * overallRank() gives the place within the whole 細項 (all S first, then A, …).
 */

export type Tier = "S" | "A" | "B" | "C" | "D";

export const TIERS: Tier[] = ["S", "A", "B", "C", "D"];

/** Hidden score range of each tier. Ranges don't overlap (scores have 1 decimal). */
export const TIER_RANGES: Record<Tier, { top: number; bottom: number }> = {
  S: { top: 10.0, bottom: 9.0 },
  A: { top: 8.9, bottom: 7.5 },
  B: { top: 7.4, bottom: 5.0 },
  C: { top: 4.9, bottom: 3.0 },
  D: { top: 2.9, bottom: 0.0 },
};

/** Which tier a stored score belongs to. */
export function tierOf(score: number): Tier {
  return TIERS.find((t) => score >= TIER_RANGES[t].bottom) ?? "D";
}

/** One of the user's existing rankings in a 細項. */
export interface RankedItem {
  id: string;
  tier: Tier;
  rank_position: number;
}

/** What gets written back to the database for each ranking. */
export interface RankUpdate {
  id: string;
  tier: Tier;
  rank_position: number;
  score: number;
}

/** Places that are tied with each other (usually just one). */
type Group = string[];

/** Where the new place ends up inside its tier. */
export type Placement =
  | { kind: "insert"; index: number } // becomes its own group at this index
  | { kind: "tie"; index: number }; // joins the existing group at this index

export interface Session {
  tier: Tier;
  groups: Group[];
  /** The answer is somewhere in group slots lo..hi (inclusive). */
  lo: number;
  hi: number;
  asked: number;
  placement: Placement | null;
}

export type Choice = "new" | "existing" | "skip";

/** Group the places of one tier, best first. */
export function buildGroups(items: RankedItem[], tier: Tier): Group[] {
  const sorted = items
    .filter((i) => i.tier === tier)
    .sort((a, b) => a.rank_position - b.rank_position || a.id.localeCompare(b.id));
  const groups: Group[] = [];
  let lastRank: number | null = null;
  for (const item of sorted) {
    if (item.rank_position === lastRank) groups[groups.length - 1].push(item.id);
    else {
      groups.push([item.id]);
      lastRank = item.rank_position;
    }
  }
  return groups;
}

/** Start sorting a new place inside its tier. If the tier is empty, it's placed right away. */
export function startSession(items: RankedItem[], tier: Tier): Session {
  const groups = buildGroups(items, tier);
  return settle({ tier, groups, lo: 0, hi: groups.length, asked: 0, placement: null });
}

function settle(s: Session): Session {
  if (s.placement === null && s.lo >= s.hi) return { ...s, placement: { kind: "insert", index: s.lo } };
  return s;
}

/** Skip sorting: the new place goes to the bottom of its tier. */
export function placeAtBottom(s: Session): Session {
  return { ...s, placement: { kind: "insert", index: s.groups.length } };
}

/** Which existing place to compare with next, or null when finished. */
export function currentComparison(s: Session): { groupIndex: number; itemId: string } | null {
  if (s.placement) return null;
  const mid = Math.floor((s.lo + s.hi) / 2);
  return { groupIndex: mid, itemId: s.groups[mid][0] };
}

/** Apply the user's answer and move to the next question (or finish). */
export function answer(s: Session, choice: Choice): Session {
  const cmp = currentComparison(s);
  if (!cmp) return s;
  const mid = cmp.groupIndex;
  const asked = s.asked + 1;
  if (choice === "skip") return { ...s, asked, placement: { kind: "tie", index: mid } };
  if (choice === "new") return settle({ ...s, asked, hi: mid }); // new is better → above mid
  return settle({ ...s, asked, lo: mid + 1 }); // existing is better → below mid
}

/** For the "2 / 3" label: question number now, and the most questions it could take. */
export function progress(s: Session): { current: number; total: number } {
  const remaining = s.placement ? 0 : Math.ceil(Math.log2(s.hi - s.lo + 1));
  return { current: s.asked + 1, total: s.asked + remaining };
}

/** Evenly spread hidden scores across a tier's groups, top of the range to the bottom. */
export function tierScores(tier: Tier, groupCount: number): number[] {
  const { top, bottom } = TIER_RANGES[tier];
  if (groupCount === 1) return [top];
  const step = (top - bottom) / (groupCount - 1);
  return Array.from({ length: groupCount }, (_, k) => Math.round((top - k * step) * 10) / 10);
}

/** Turn the groups of every tier into rank positions (per tier) + hidden scores. */
function layout(groupsByTier: Record<Tier, Group[]>): RankUpdate[] {
  const out: RankUpdate[] = [];
  for (const tier of TIERS) {
    const groups = groupsByTier[tier];
    const scores = tierScores(tier, groups.length);
    let above = 0; // restarts for each tier
    groups.forEach((group, k) => {
      for (const id of group) out.push({ id, tier, rank_position: above + 1, score: scores[k] });
      above += group.length;
    });
  }
  return out;
}

function groupsOf(items: RankedItem[]): Record<Tier, Group[]> {
  const g = {} as Record<Tier, Group[]>;
  for (const t of TIERS) g[t] = buildGroups(items, t);
  return g;
}

/**
 * Place within the whole 細項, for 「排第 N 名」:
 * everything in better tiers + the place's position inside its own tier.
 */
export function overallRank(item: RankedItem, all: RankedItem[]): number {
  const better = TIERS.slice(0, TIERS.indexOf(item.tier));
  return all.filter((o) => better.includes(o.tier)).length + item.rank_position;
}

/** Sort best → worst across the whole 細項. */
export function compareRank(a: RankedItem, b: RankedItem): number {
  return TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.rank_position - b.rank_position;
}

/**
 * Final positions and scores for the whole 細項 after adding the new place.
 * `items` must NOT include the new place.
 */
export function placeNewItem(items: RankedItem[], newId: string, tier: Tier, placement: Placement): RankUpdate[] {
  const groupsByTier = groupsOf(items);
  const groups = groupsByTier[tier].map((g) => [...g]);
  if (placement.kind === "tie") groups[placement.index].push(newId);
  else groups.splice(placement.index, 0, [newId]);
  groupsByTier[tier] = groups;
  return layout(groupsByTier);
}

/** Recompute positions and scores without changing order (e.g. after a place moves away). */
export function recompute(items: RankedItem[]): RankUpdate[] {
  return layout(groupsOf(items));
}
