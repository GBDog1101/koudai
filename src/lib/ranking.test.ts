import { describe, expect, it } from "vitest";
import {
  answer,
  compareRank,
  overallRank,
  bucketScores,
  currentComparison,
  placeNewItem,
  progress,
  recompute,
  startSession,
  type Choice,
  type Feeling,
  type RankedItem,
  type RankUpdate,
  type Session,
} from "./ranking";

/** Simulate a user who has a "true" preference order and answers honestly. */
function rankByTaste(trueOrder: string[], feeling: Feeling = "like") {
  let items: RankedItem[] = [];
  let maxQuestions = 0;
  for (const id of trueOrder.slice().sort()) {
    // add in a scrambled (alphabetical) order, not the true order
    let s: Session = startSession(items, feeling);
    while (!s.placement) {
      const cmp = currentComparison(s)!;
      const choice: Choice =
        trueOrder.indexOf(id) < trueOrder.indexOf(cmp.itemId) ? "new" : "existing";
      s = answer(s, choice);
    }
    maxQuestions = Math.max(maxQuestions, s.asked);
    items = placeNewItem(items, id, feeling, s.placement);
  }
  return { items: items as RankUpdate[], maxQuestions };
}

const order = (items: RankUpdate[]) => [...items].sort(compareRank).map((i) => i.id);

describe("bucketScores", () => {
  it("puts a single item at the top of its bucket", () => {
    expect(bucketScores("like", 1)).toEqual([10]);
    expect(bucketScores("ok", 1)).toEqual([6.6]);
    expect(bucketScores("dislike", 1)).toEqual([3.3]);
  });

  it("spreads evenly from top to bottom", () => {
    expect(bucketScores("like", 2)).toEqual([10, 6.7]);
    expect(bucketScores("like", 4)).toEqual([10, 8.9, 7.8, 6.7]);
    expect(bucketScores("dislike", 4)).toEqual([3.3, 2.2, 1.1, 0]);
  });
});

describe("startSession", () => {
  it("needs no questions when the bucket is empty", () => {
    const s = startSession([], "like");
    expect(s.placement).toEqual({ kind: "insert", index: 0 });
    expect(currentComparison(s)).toBeNull();
  });

  it("ignores items with a different feeling", () => {
    const items: RankedItem[] = [{ id: "a", feeling: "ok", rank_position: 1 }];
    const s = startSession(items, "like");
    expect(s.placement).not.toBeNull();
  });

  it("compares with the middle item first", () => {
    const items: RankedItem[] = ["a", "b", "c", "d", "e"].map((id, i) => ({
      id,
      feeling: "like",
      rank_position: i + 1,
    }));
    expect(currentComparison(startSession(items, "like"))?.itemId).toBe("c");
  });
});

describe("binary insertion", () => {
  it("places 10 places in the correct order", () => {
    const truth = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"];
    const { items } = rankByTaste(truth);
    expect(order(items)).toEqual(truth);
    expect(items.map((i) => i.rank_position).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it("takes at most about log2(n) questions — 6 for 50 places", () => {
    const truth = Array.from({ length: 51 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    const { items, maxQuestions } = rankByTaste(truth);
    expect(order(items)).toEqual(truth);
    expect(maxQuestions).toBeLessThanOrEqual(6);
  });

  it("gives the best place 10.0 and the worst 6.7 in the like bucket", () => {
    const { items } = rankByTaste(["x", "y", "z"]);
    const byId = Object.fromEntries(items.map((i) => [i.id, i.score]));
    expect(byId).toEqual({ x: 10, y: 8.4, z: 6.7 });
  });

  it("scores always go down as rank goes down", () => {
    const { items } = rankByTaste(["a", "b", "c", "d", "e", "f", "g"]);
    const sorted = [...items].sort((a, b) => a.rank_position - b.rank_position);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].score).toBeLessThan(sorted[i - 1].score);
    }
  });
});

describe("skip = tie", () => {
  it("shares rank and score with the compared item", () => {
    const items: RankedItem[] = [
      { id: "a", feeling: "like", rank_position: 1 },
      { id: "b", feeling: "like", rank_position: 2 },
      { id: "c", feeling: "like", rank_position: 3 },
    ];
    let s = startSession(items, "like");
    expect(currentComparison(s)?.itemId).toBe("b");
    s = answer(s, "skip");
    expect(s.placement).toEqual({ kind: "tie", index: 1 });

    const result = placeNewItem(items, "new", "like", s.placement!);
    const byId = Object.fromEntries(result.map((r) => [r.id, r]));
    expect(byId.new.rank_position).toBe(2);
    expect(byId.b.rank_position).toBe(2);
    expect(byId.new.score).toBe(byId.b.score);
    expect(byId.c.rank_position).toBe(4); // competition ranking: 1, 2, 2, 4
  });

  it("keeps ties as one group in later comparisons", () => {
    const items: RankedItem[] = [
      { id: "a", feeling: "like", rank_position: 1 },
      { id: "b", feeling: "like", rank_position: 1 },
    ];
    const s = startSession(items, "like");
    expect(s.tiers).toEqual([["a", "b"]]);
    expect(progress(s)).toEqual({ current: 1, total: 1 });
  });
});

describe("buckets across the subcategory", () => {
  it("ranks liked places above ok above disliked", () => {
    let items: RankedItem[] = [];
    for (const [id, feeling] of [
      ["bad", "dislike"],
      ["meh", "ok"],
      ["great", "like"],
    ] as const) {
      const s = startSession(items, feeling);
      items = placeNewItem(items, id, feeling, s.placement!);
    }
    const all = items as RankUpdate[];
    const byId = Object.fromEntries(all.map((r) => [r.id, r]));
    // Stored per feeling group…
    expect(byId.great).toMatchObject({ rank_position: 1, score: 10 });
    expect(byId.meh).toMatchObject({ rank_position: 1, score: 6.6 });
    expect(byId.bad).toMatchObject({ rank_position: 1, score: 3.3 });
    // …shown as the place in the whole subcategory.
    expect(overallRank(byId.great, all)).toBe(1);
    expect(overallRank(byId.meh, all)).toBe(2);
    expect(overallRank(byId.bad, all)).toBe(3);
    expect(order(all)).toEqual(["great", "meh", "bad"]);
  });

  it("only changes scores inside the new item's bucket", () => {
    const items: RankedItem[] = [
      { id: "l1", feeling: "like", rank_position: 1 },
      { id: "o1", feeling: "ok", rank_position: 2 },
    ];
    const s = answer(startSession(items, "like"), "existing");
    const result = placeNewItem(items, "l2", "like", s.placement!);
    const byId = Object.fromEntries(result.map((r) => [r.id, r]));
    expect(byId.l1.score).toBe(10);
    expect(byId.l2.score).toBe(6.7);
    expect(byId.o1).toMatchObject({ rank_position: 1, score: 6.6 });
    expect(overallRank(byId.o1, result)).toBe(3);
  });
});

describe("progress", () => {
  it("counts questions like 1 / 3", () => {
    const items: RankedItem[] = Array.from({ length: 7 }, (_, i) => ({
      id: `p${i}`,
      feeling: "like" as const,
      rank_position: i + 1,
    }));
    let s = startSession(items, "like");
    expect(progress(s)).toEqual({ current: 1, total: 3 });
    s = answer(s, "new");
    expect(progress(s).current).toBe(2);
  });
});

describe("overallRank", () => {
  it("counts ties like 1, 2, 2, 4 across groups", () => {
    const all: RankedItem[] = [
      { id: "a", feeling: "like", rank_position: 1 },
      { id: "b", feeling: "like", rank_position: 2 },
      { id: "c", feeling: "like", rank_position: 2 },
      { id: "d", feeling: "ok", rank_position: 1 },
      { id: "e", feeling: "dislike", rank_position: 1 },
    ];
    expect(all.map((i) => overallRank(i, all))).toEqual([1, 2, 2, 4, 5]);
  });
});

describe("recompute", () => {
  it("closes gaps after a place is removed", () => {
    const items: RankedItem[] = [
      { id: "a", feeling: "like", rank_position: 1 },
      { id: "c", feeling: "like", rank_position: 3 },
    ];
    expect(recompute(items)).toEqual([
      { id: "a", feeling: "like", rank_position: 1, score: 10 },
      { id: "c", feeling: "like", rank_position: 2, score: 6.7 },
    ]);
  });
});
