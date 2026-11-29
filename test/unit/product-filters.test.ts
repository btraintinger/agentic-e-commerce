import { describe, expect, it } from "vitest";
import { productFilters } from "@/server/catalog/input";

const message = "maxPrice must not be below minPrice";

describe("productFilters price range", () => {
  it("rejects a minimum above the maximum on the maxPrice path", () => {
    const result = productFilters.safeParse({ minPrice: 101, maxPrice: 100 });

    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ["maxPrice"], message }),
    ]);
  });

  it.each([
    ["equal bounds", { minPrice: 100, maxPrice: 100 }],
    ["an ordered range", { minPrice: 0, maxPrice: 100 }],
    ["only a minimum", { minPrice: 100 }],
    ["only a maximum", { maxPrice: 100 }],
    ["no bounds", {}],
    ["no input fields but a limit", { limit: 10 }],
    ["a negative minimum", { minPrice: -5, maxPrice: 100 }],
    ["a negative range", { minPrice: -10, maxPrice: -5 }],
    [
      "the largest safe integers",
      { minPrice: Number.MAX_SAFE_INTEGER, maxPrice: Number.MAX_SAFE_INTEGER },
    ],
  ])("accepts %s", (_name, input) => {
    expect(productFilters.safeParse(input).success).toBe(true);
  });

  it("keeps negative and oversized bounds ordered by value", () => {
    expect(
      productFilters.safeParse({ minPrice: -5, maxPrice: -10 }).error?.issues,
    ).toEqual([expect.objectContaining({ path: ["maxPrice"], message })]);
    expect(
      productFilters.safeParse({
        minPrice: Number.MAX_SAFE_INTEGER,
        maxPrice: 0,
      }).success,
    ).toBe(false);
  });

  it("still rejects non-integer and unsafe bounds as before", () => {
    for (const minPrice of [1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
      const result = productFilters.safeParse({ minPrice });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map(({ path }) => path)).toEqual([
        ["minPrice"],
      ]);
    }
  });

  it("does not add the range issue when a bound is already invalid", () => {
    const result = productFilters.safeParse({ minPrice: 5, maxPrice: 1.5 });

    expect(result.error?.issues.map(({ message: text }) => text)).not.toContain(
      message,
    );
  });

  it("keeps the other filter rules", () => {
    expect(productFilters.safeParse({ limit: 101 }).success).toBe(false);
    expect(
      productFilters.safeParse({ limit: 100, offset: 10_000 }).success,
    ).toBe(true);
    expect(productFilters.safeParse({ category: "not-a-uuid" }).success).toBe(
      false,
    );
    expect(productFilters.parse({ q: "  laptop " }).q).toBe("laptop");
  });
});
