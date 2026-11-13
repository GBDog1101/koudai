import { describe, expect, it } from "vitest";
import {
  TIERS,
  TIER_RANGES,
  answer,
  compareRank,
  currentComparison,
  overallRank,
  placeAtBottom,
  placeNewItem,
  progress,
  recompute,
  startSession,
  tierOf,
  tierScores,
  type Choice,
  type RankUpdate,
  type RankedItem,
  type Session,
  type Tier,
} from "./ranking";

/** Simulate a user who has a "true" preference order and answers honestly. */
function rankByTaste(trueOrder: string[], tier: Tier = "A") {
  let items: RankedItem[] = [];
  let maxQuestions = 0;
  for (const id of trueOrder.slice().sort()) {
    let s: Session = startSession(items, tier);
    while (!s.placement) {
      const cmp = currentComparison(s)!;
      const choice: Choice = trueOrder.indexOf(id) < trueOrder.indexOf(cmp.itemId) ? "new" : "existing";
      s = answer(s, choice);
    }
    maxQuestions = Math.max(maxQuestions, s.asked);
    items = placeNewItem(items, id, tier, s.placement);
  }
  return { items: items as RankUpdate[], maxQuestions };
}

const order = (items: RankUpdate[]) => [...items].sort(compareRank).map((i) => i.id);
const item = (id: string, tier: Tier, rank_position: number): RankedItem => ({ id, tier, rank_position });

describe("tier ranges", () => {
  it("don't overlap and go from 10 down to 0", () => {
    expect(TIER_RANGES.S.top).toBe(10);
    expect(TIER_RANGES.D.bottom).toBe(0);
    for (let i = 1; i < TIERS.length; i++) {
      expect(TIER_RANGES[TIERS[i]].top).toBeCloseTo(TIER_RANGES[TIERS[i - 1]].bottom - 0.1);
    }
  });

  it("tierOf matches the database conversion", () => {
    expect([10, 9, 8.9, 7.5, 7.4, 5, 4.9, 3, 2.9, 0].map(tierOf)).toEqual(
      ["S", "S", "A", "A", "B", "B", "C", "C", "D", "D"],
    );
  });

  it("every hidden score stays inside its tier", () => {
    for (const t of TIERS) {
      for (const n of [1, 2, 5, 17]) {
        for (const s of tierScores(t, n)) expect(tierOf(s)).toBe(t);
      }
    }
  });
});

describe("tierScores", () => {
  it("puts a single place at the top of its tier", () => {
    expect(tierScores("S", 1)).toEqual([10]);
    expect(tierScores("B", 1)).toEqual([7.4]);
  });
  it("spreads evenly from top to bottom", () => {
    expect(tierScores("S", 2)).toEqual([10, 9]);
    expect(tierScores("B", 4)).toEqual([7.4, 6.6, 5.8, 5]);
  });
});

describe("startSession", () => {
  it("needs no questions when the tier is empty", () => {
    const s = startSession([], "S");
    expect(s.placement).toEqual({ kind: "insert", index: 0 });
    expect(currentComparison(s)).toBeNull();
  });
  it("ignores places in other tiers", () => {
    expect(startSession([item("a", "B", 1)], "S").placement).not.toBeNull();
  });
  it("compares with the middle place first", () => {
    const items = ["a", "b", "c", "d", "e"].map((id, i) => item(id, "A", i + 1));
    expect(currentComparison(startSession(items, "A"))?.itemId).toBe("c");
  });
});

describe("skipping the sorting", () => {
  it("puts the new place at the bottom of its tier", () => {
    const items = [item("a", "A", 1), item("b", "A", 2), item("x", "B", 1)];
    const s = placeAtBottom(startSession(items, "A"));
    const byId = Object.fromEntries(placeNewItem(items, "new", "A", s.placement!).map((r) => [r.id, r]));
    expect(byId.new.rank_position).toBe(3);
    expect(byId.new.score).toBe(7.5);
    expect(byId.x.tier).toBe("B");
  });
});

describe("binary insertion inside a tier", () => {
  it("places 10 places in the correct order", () => {
    const truth = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"];
    const { items } = rankByTaste(truth);
    expect(order(items)).toEqual(truth);
  });
  it("takes at most about log2(n) questions — 6 for 50 places", () => {
    const truth = Array.from({ length: 51 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    const { items, maxQuestions } = rankByTaste(truth);
    expect(order(items)).toEqual(truth);
    expect(maxQuestions).toBeLessThanOrEqual(6);
  });
  it("hidden scores go down as rank goes down", () => {
    const { items } = rankByTaste(["a", "b", "c", "d", "e", "f", "g"], "S");
    const sorted = [...items].sort((a, b) => a.rank_position - b.rank_position);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].score).toBeLessThan(sorted[i - 1].score);
  });
});

describe("很難比 = tie", () => {
  it("shares rank and score with the compared place", () => {
    const items = [item("a", "S", 1), item("b", "S", 2), item("c", "S", 3)];
    let s = startSession(items, "S");
    expect(currentComparison(s)?.itemId).toBe("b");
    s = answer(s, "skip");
    const byId = Object.fromEntries(placeNewItem(items, "new", "S", s.placement!).map((r) => [r.id, r]));
    expect(byId.new.rank_position).toBe(2);
    expect(byId.b.rank_position).toBe(2);
    expect(byId.new.score).toBe(byId.b.score);
    expect(byId.c.rank_position).toBe(4); // 1, 2, 2, 4
  });
  it("keeps ties as one group", () => {
    const s = startSession([item("a", "S", 1), item("b", "S", 1)], "S");
    expect(s.groups).toEqual([["a", "b"]]);
    expect(progress(s)).toEqual({ current: 1, total: 1 });
  });
});

describe("across the whole 細項", () => {
  it("ranks S above A above … D", () => {
    let items: RankedItem[] = [];
    for (const [id, tier] of [["d", "D"], ["b", "B"], ["s", "S"], ["c", "C"], ["a", "A"]] as const) {
      items = placeNewItem(items, id, tier, startSession(items, tier).placement!);
    }
    const all = items as RankUpdate[];
    expect(order(all)).toEqual(["s", "a", "b", "c", "d"]);
    const byId = Object.fromEntries(all.map((r) => [r.id, r]));
    expect(all.map((r) => overallRank(r, all)).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(overallRank(byId.c, all)).toBe(4);
    // Sorting by hidden score gives the same order.
    expect([...all].sort((x, y) => y.score - x.score).map((r) => r.id)).toEqual(["s", "a", "b", "c", "d"]);
  });

  it("only changes scores inside the new place's tier", () => {
    const items = [item("s1", "S", 1), item("a1", "A", 1)];
    const s = answer(startSession(items, "S"), "existing");
    const byId = Object.fromEntries(placeNewItem(items, "s2", "S", s.placement!).map((r) => [r.id, r]));
    expect(byId.s1.score).toBe(10);
    expect(byId.s2.score).toBe(9);
    expect(byId.a1).toMatchObject({ rank_position: 1, score: 8.9 });
  });
});

describe("overallRank", () => {
  it("counts ties like 1, 2, 2, 4 across tiers", () => {
    const all = [item("a", "S", 1), item("b", "S", 2), item("c", "S", 2), item("d", "A", 1), item("e", "D", 1)];
    expect(all.map((i) => overallRank(i, all))).toEqual([1, 2, 2, 4, 5]);
  });
});

describe("recompute", () => {
  it("closes gaps after a place moves away", () => {
    expect(recompute([item("a", "S", 1), item("c", "S", 3)])).toEqual([
      { id: "a", tier: "S", rank_position: 1, score: 10 },
      { id: "c", tier: "S", rank_position: 2, score: 9 },
    ]);
  });
});
