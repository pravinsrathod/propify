import { describe, expect, it } from "vitest";
import { charmRound, priceProduct } from "../src/pricing.js";

const rules = { markup: 2.5, gstRate: 0.18, minMargin: 0.3 };

describe("charmRound", () => {
  it.each([
    [437, 449],
    [449, 449],
    [1012, 1099],
    [3410, 3499],
    [7300, 7499],
  ])("%d -> %d", (input, out) => expect(charmRound(input)).toBe(out));
});

describe("priceProduct", () => {
  it("includes GST and clears the margin floor", () => {
    const r = priceProduct(350, 70, rules);
    // 420 * 2.5 * 1.18 = 1239 -> 1299
    expect(r.price).toBe(1299);
    expect(r.ok).toBe(true);
    expect(r.margin).toBeGreaterThan(0.6);
    expect(r.compareAtPrice).toBeGreaterThan(r.price);
  });

  it("flags low margins", () => {
    expect(priceProduct(400, 100, { ...rules, markup: 1.1 }).ok).toBe(false);
  });

  it("rejects negative costs", () => {
    expect(() => priceProduct(-1, 0, rules)).toThrow();
  });
});
