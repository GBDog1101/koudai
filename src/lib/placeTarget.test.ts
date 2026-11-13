import { describe, expect, it } from "vitest";
import type { Category } from "./data";
import { guessSubcategory, type PlaceTarget } from "./placeTarget";

const names = ["拉麵", "小吃", "甜點", "牛肉麵", "麵食", "豆花", "麵包", "早午餐", "早餐店", "其他"];
const food: Category = {
  id: 1,
  name: "美食",
  color_ring: "",
  color_text: "",
  sort_order: 1,
  subcategories: names.map((name, i) => ({ id: i + 1, category_id: 1, name, sort_order: i })),
};
const guess = (name: string, hint = "") =>
  names[(guessSubcategory(food, { name, hint } as PlaceTarget) ?? 0) - 1] ?? null;

describe("guessSubcategory", () => {
  it("prefers the specific 細項", () => {
    expect(guess("林東芳牛肉麵")).toBe("牛肉麵");
    expect(guess("騷豆花")).toBe("豆花");
    expect(guess("吳寶春麵包店")).toBe("麵包");
    expect(guess("一蘭拉麵")).toBe("拉麵");
    expect(guess("老王麵館")).toBe("麵食");
  });
  it("tells 早午餐 from 早餐店", () => {
    expect(guess("Miss V Brunch")).toBe("早午餐");
    expect(guess("美而美早餐")).toBe("早餐店");
  });
  it("only picks 細項 that exist in the category", () => {
    expect(guess("Some Bar")).toBeNull();
  });
});
