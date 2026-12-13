import { describe, expect, test } from "vitest";
import type { OfferView, VariantView } from "@/agent/views";
import {
  label,
  sortVariants,
  summarizeOffers,
  valueText,
} from "@/components/product/product-format";

const makeOffer = (
  vendor: string,
  price: number,
  stock: OfferView["stock"],
  overrides: Partial<OfferView> = {},
): OfferView => ({
  id: `${vendor}-${price}`,
  vendor,
  price,
  shippingCost: 490,
  freeShippingThreshold: 15000,
  deliveryDays: { min: 2, max: 4 },
  stock,
  ...overrides,
});

const makeVariant = (
  name: string,
  attributes: VariantView["attributes"] = {},
): VariantView => ({
  name,
  attributes,
  offers: [],
});

describe("label", () => {
  test("turns snake_case and kebab-case into sentence case", () => {
    expect(label("free_shipping")).toBe("Free shipping");
    expect(label("water-resistant")).toBe("Water resistant");
    expect(label("fit")).toBe("Fit");
  });

  test("uppercases known acronyms anywhere in the key", () => {
    expect(label("ram")).toBe("RAM");
    expect(label("ssd")).toBe("SSD");
    expect(label("usb_ports")).toBe("USB ports");
    expect(label("front-hdmi-output")).toBe("Front HDMI output");
    expect(label("uhd_tv")).toBe("UHD TV");
  });
});

describe("valueText", () => {
  test("formats booleans as Yes/No and other values as strings", () => {
    expect(valueText(true)).toBe("Yes");
    expect(valueText(false)).toBe("No");
    expect(valueText(42)).toBe("42");
    expect(valueText("cotton")).toBe("cotton");
  });
});

describe("sortVariants", () => {
  test("sorts clothing sizes from XXS through XXXXL including 2XL–4XL", () => {
    const input = [
      makeVariant("4XL", { size: "4XL" }),
      makeVariant("L", { size: "L" }),
      makeVariant("XXS", { size: "XXS" }),
      makeVariant("3XL", { size: "3XL" }),
      makeVariant("S", { size: "S" }),
      makeVariant("2XL", { size: "2XL" }),
      makeVariant("XS", { size: "XS" }),
      makeVariant("XL", { size: "XL" }),
      makeVariant("M", { size: "M" }),
      makeVariant("XXL", { size: "XXL" }),
    ];

    expect(sortVariants(input).map((v) => v.name)).toEqual([
      "XXS",
      "XS",
      "S",
      "M",
      "L",
      "XL",
      "2XL",
      "XXL",
      "3XL",
      "4XL",
    ]);
  });

  test("sorts numeric sizes ascending including decimal commas like 42,5", () => {
    const input = [
      makeVariant("EU 42,5", { size: "42,5" }),
      makeVariant("EU 9", { size: "9" }),
      makeVariant("EU 42", { size: "42" }),
      makeVariant("EU 38.5", { size: "38.5" }),
    ];

    expect(sortVariants(input).map((v) => v.name)).toEqual([
      "EU 9",
      "EU 38.5",
      "EU 42",
      "EU 42,5",
    ]);
  });

  test("treats a comma as decimal only when followed by a single digit", () => {
    const input = [
      makeVariant("A", { size: "38,39" }),
      makeVariant("B", { size: "38,5" }),
    ];

    expect(sortVariants(input).map((v) => v.name)).toEqual(["B", "A"]);
  });

  test("reads size from the variant name when no size attribute is set", () => {
    const input = [makeVariant("Black / XL"), makeVariant("Black / S")];

    expect(sortVariants(input).map((v) => v.name)).toEqual([
      "Black / S",
      "Black / XL",
    ]);
  });

  test("falls back to input order when variants have no common sortable size", () => {
    const input = [
      makeVariant("Zebra", { size: "zebra" }),
      makeVariant("Apple", { size: "apple" }),
    ];

    expect(sortVariants(input).map((v) => v.name)).toEqual(["Zebra", "Apple"]);
  });
});

describe("summarizeOffers", () => {
  test("sorts in-stock offers before out-of-stock offers, cheapest first", () => {
    const result = summarizeOffers([
      makeOffer("Cheapest Gone", 2000, "NO"),
      makeOffer("Expensive", 4900, "ALOT"),
      makeOffer("Best", 4500, "LITTLE"),
      makeOffer("Also Gone", 4500, "NO"),
    ]);

    expect(result.offers.map((o) => o.vendor)).toEqual([
      "Best",
      "Expensive",
      "Cheapest Gone",
      "Also Gone",
    ]);
    expect(result.lowest).toBe(4500);
    expect(result.hasHigher).toBe(true);
  });

  test("sets hasHigher to false when all in-stock offers share one price", () => {
    const tied = summarizeOffers([
      makeOffer("A", 1000, "ALOT"),
      makeOffer("B", 1000, "ALOT"),
      makeOffer("Gone", 1500, "NO"),
    ]);
    expect(tied.lowest).toBe(1000);
    expect(tied.hasHigher).toBe(false);
  });

  test("returns undefined lowest when every offer is out of stock", () => {
    const soldOut = summarizeOffers([makeOffer("Gone", 1000, "NO")]);
    expect(soldOut.inStock).toHaveLength(0);
    expect(soldOut.lowest).toBeUndefined();
    expect(soldOut.hasHigher).toBe(false);
  });
});
