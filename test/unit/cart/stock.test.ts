import { expect, test } from "vitest";
import { maxQuantity } from "@/cart/stock";
import { validateCart, type CartOffer } from "@/server/cart/validate";

test("the stock levels give the most items of an offer", () => {
  expect(maxQuantity("NO")).toBe(0);
  expect(maxQuantity("LITTLE")).toBe(10);
  expect(maxQuantity("ALOT")).toBe(9999);
});

const base: CartOffer = {
  offer: {
    id: "a",
    variantId: "v",
    vendorId: "vendor",
    warehouseId: "w",
    price: 1000,
    currency: "EUR",
    shippingCost: 400,
    freeShippingThreshold: 3000,
    deliveryDaysMin: 1,
    deliveryDaysMax: 2,
    stock: "ALOT",
  },
  productId: "p",
  variantId: "v",
  productName: "P",
  variantName: "V",
  categoryId: "c",
  packageTax: null,
  vendorName: "Vendor",
};

const now = new Date("2026-11-20T12:00:00Z");

test("the server accepts a quantity exactly at the cap and refuses one more", () => {
  for (const stock of ["LITTLE", "ALOT"] as const) {
    const entry = { ...base, offer: { ...base.offer, stock } };
    const cap = maxQuantity(stock);
    const at = validateCart(
      { items: [{ offerId: "a", quantity: cap }] },
      [entry],
      undefined,
      now,
    );
    const over = validateCart(
      { items: [{ offerId: "a", quantity: cap + 1 }] },
      [entry],
      undefined,
      now,
    );
    expect(at.issues).toEqual([]);
    expect(over.issues.map(({ code }) => code)).toEqual(["OUT_OF_STOCK"]);
  }
  const none = validateCart(
    { items: [{ offerId: "a", quantity: 1 }] },
    [{ ...base, offer: { ...base.offer, stock: "NO" } }],
    undefined,
    now,
  );
  expect(none.issues.map(({ code }) => code)).toEqual(["OUT_OF_STOCK"]);
});

test("freeShippingMissing names the euro cents missing to the lowest threshold", () => {
  const other: CartOffer = {
    ...base,
    offer: {
      ...base.offer,
      id: "b",
      price: 500,
      shippingCost: 300,
      freeShippingThreshold: 1500,
    },
  };
  const noThreshold: CartOffer = {
    ...base,
    offer: { ...base.offer, id: "c", freeShippingThreshold: null },
  };
  const free: CartOffer = {
    ...base,
    offer: {
      ...base.offer,
      id: "d",
      shippingCost: 0,
      freeShippingThreshold: null,
    },
  };
  const cases: [CartOffer[], number[], number | null][] = [
    [[base], [1], 2000],
    [[base], [3], 0],
    [[base, other], [1, 1], 0],
    [[base, other], [1, 2], 0],
    [[noThreshold], [2], null],
    [[free], [2], 0],
    [[free, base], [1, 1], 1000],
  ];
  for (const [entries, quantities, missing] of cases) {
    const items = entries.map((entry, index) => ({
      offerId: entry.offer.id,
      quantity: quantities[index] ?? 1,
    }));
    const [shipment] = validateCart(
      { items },
      entries,
      undefined,
      now,
    ).shipments;
    expect(shipment?.freeShippingMissing).toBe(missing);
  }
});
