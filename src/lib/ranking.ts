/**
 * Ranking algorithm (SPEC.md section 5).
 *
 * Pure functions only — no database, no React — so it is easy to test.
 *
 * How it works, in plain words:
 * 1. The feeling (喜歡 / 還可以 / 不太行) picks a score range ("bucket").
 * 2. We look at the user's places in the same subcategory AND same bucket, best → worst.
 * 3. We ask "which do you like more?" against the middle one, then keep halving
 *    the list (binary search) until we know where the new place goes.
 * 4. "很難比,跳過" means "about the same": the new place ties with that one.
 * 5. Scores inside the bucket are spread evenly from the top of the range to the bottom.
 *
 * Ties are stored as places sharing the same rank_position.
 * rank_position is counted inside each feeling group (SPEC v2), "competition style": 1, 2, 2, 4 …
 * For display, overallRank() turns it into the place within the whole subcategory
 * (all 喜歡 first, then 還可以, then 不太行).
 */

export type Feeling = "like" | "ok" | "dislike";

export const FEELINGS: Feeling[] = ["like", "ok", "dislike"];

export const BUCKETS: Record<Feeling, { top: number; bottom: number }> = {
  like: { top: 10.0, bottom: 6.7 },
  ok: { top: 6.6, bottom: 3.4 },
  dislike: { top: 3.3, bottom: 0.0 },
};

/** One of the user's existing logs in a subcategory. */
export interface RankedItem {
  id: string;
  feeling: Feeling;
  rank_position: number;
}

/** What gets written back to the database for each log. */
export interface RankUpdate {
  id: string;
  feeling: Feeling;
  rank_position: number;
  score: number;
}

/** A group of tied items (usually just one). */
type Tier = string[];

/** Where the new item ends up inside its bucket. */
export type Placement =
  | { kind: "insert"; index: number } // becomes its own tier at this tier index
  | { kind: "tie"; index: number }; // joins the existing tier at this index

export interface Session {
  feeling: Feeling;
  tiers: Tier[];
  /** The answer is somewhere in tier slots lo..hi (inclusive). */
  lo: number;
  hi: number;
  asked: number;
  placement: Placement | null;
}

export type Choice = "new" | "existing" | "skip";

/** Group items of one feeling into tiers, best first. */
export function buildTiers(items: RankedItem[], feeling: Feeling): Tier[] {
  const sorted = items
    .filter((i) => i.feeling === feeling)
    .sort((a, b) => a.rank_position - b.rank_position || a.id.localeCompare(b.id));
  const tiers: Tier[] = [];
  let lastRank: number | null = null;
  for (const item of sorted) {
    if (item.rank_position === lastRank) {
      tiers[tiers.length - 1].push(item.id);
    } else {
      tiers.push([item.id]);
      lastRank = item.rank_position;
    }
  }
  return tiers;
}

/** Start comparing a new item. If the bucket is empty, it's placed right away. */
export function startSession(items: RankedItem[], feeling: Feeling): Session {
  const tiers = buildTiers(items, feeling);
  const session: Session = { feeling, tiers, lo: 0, hi: tiers.length, asked: 0, placement: null };
  return settle(session);
}

function settle(s: Session): Session {
  if (s.placement === null && s.lo >= s.hi) {
    return { ...s, placement: { kind: "insert", index: s.lo } };
  }
  return s;
}

/** Which existing item to compare with next, or null when finished. */
export function currentComparison(s: Session): { tierIndex: number; itemId: string } | null {
  if (s.placement) return null;
  const mid = Math.floor((s.lo + s.hi) / 2);
  return { tierIndex: mid, itemId: s.tiers[mid][0] };
}

/** Apply the user's answer and move to the next question (or finish). */
export function answer(s: Session, choice: Choice): Session {
  const cmp = currentComparison(s);
  if (!cmp) return s;
  const mid = cmp.tierIndex;
  const asked = s.asked + 1;
  if (choice === "skip") {
    return { ...s, asked, placement: { kind: "tie", index: mid } };
  }
  if (choice === "new") {
    // New place is better → it goes above mid.
    return settle({ ...s, asked, hi: mid });
  }
  // Existing place is better → new goes below mid.
  return settle({ ...s, asked, lo: mid + 1 });
}

/** For the "2 / 3" label: question number now, and the most questions it could take. */
export function progress(s: Session): { current: number; total: number } {
  const remaining = s.placement ? 0 : Math.ceil(Math.log2(s.hi - s.lo + 1));
  return { current: s.asked + 1, total: s.asked + remaining };
}

/** Evenly spread scores across tiers, top of bucket to bottom. Rounded to 1 decimal. */
export function bucketScores(feeling: Feeling, tierCount: number): number[] {
  const { top, bottom } = BUCKETS[feeling];
  if (tierCount === 1) return [top];
  const step = (top - bottom) / (tierCount - 1);
  return Array.from({ length: tierCount }, (_, k) => round1(top - k * step));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Turn tiers for all three buckets into rank positions (per bucket) + scores for every item. */
function layout(tiersByFeeling: Record<Feeling, Tier[]>): RankUpdate[] {
  const out: RankUpdate[] = [];
  for (const feeling of FEELINGS) {
    const tiers = tiersByFeeling[feeling];
    const scores = bucketScores(feeling, tiers.length);
    let itemsAbove = 0; // restarts for each feeling group
    tiers.forEach((tier, k) => {
      for (const id of tier) {
        out.push({ id, feeling, rank_position: itemsAbove + 1, score: scores[k] });
      }
      itemsAbove += tier.length;
    });
  }
  return out;
}

/**
 * Place within the whole subcategory, for 「排第 N 名」.
 * = everything in better feeling groups + the item's position in its own group.
 * `all` = every item in that subcategory (including `item`).
 */
export function overallRank(item: RankedItem, all: RankedItem[]): number {
  const better = FEELINGS.slice(0, FEELINGS.indexOf(item.feeling));
  return all.filter((o) => better.includes(o.feeling)).length + item.rank_position;
}

/** Sort best → worst across the whole subcategory. */
export function compareRank(a: RankedItem, b: RankedItem): number {
  return FEELINGS.indexOf(a.feeling) - FEELINGS.indexOf(b.feeling) || a.rank_position - b.rank_position;
}

/**
 * Final positions and scores for the whole subcategory after adding the new item.
 * `items` must NOT include the new item.
 */
export function placeNewItem(
  items: RankedItem[],
  newId: string,
  feeling: Feeling,
  placement: Placement,
): RankUpdate[] {
  const tiersByFeeling = {} as Record<Feeling, Tier[]>;
  for (const f of FEELINGS) tiersByFeeling[f] = buildTiers(items, f);

  const tiers = tiersByFeeling[feeling].map((t) => [...t]);
  if (placement.kind === "tie") {
    tiers[placement.index].push(newId);
  } else {
    tiers.splice(placement.index, 0, [newId]);
  }
  tiersByFeeling[feeling] = tiers;
  return layout(tiersByFeeling);
}

/** Recompute positions and scores without changing order (e.g. after removing an item). */
export function recompute(items: RankedItem[]): RankUpdate[] {
  const tiersByFeeling = {} as Record<Feeling, Tier[]>;
  for (const f of FEELINGS) tiersByFeeling[f] = buildTiers(items, f);
  return layout(tiersByFeeling);
}
