import { expect, test } from "vitest";
import {
  hasOfferWithin,
  matchVariants,
  resolveOffer,
  resolveVariant,
  toCents,
  withinRange,
} from "@/agent/shop/resolve";
import {
  cartView,
  categoryView,
  formatCartContext,
  isShopError,
  modelCartOutput,
  modelSearchOutput,
  productView,
  words,
} from "@/agent/views";
import type { ValidateResponse } from "@/cart/types";
import {
  categories,
  jacket,
  mug,
  offer,
  soldOut,
} from "../../support/shop-fixtures";

const valueOf = <T>(result: { value: T } | { error: string }) => {
  if ("error" in result) throw new Error(result.error);
  return result.value;
};
const errorOf = (result: { value: unknown } | { error: string }) =>
  "error" in result ? result.error : undefined;

test("euros become cents and a missing limit stays missing", () => {
  expect(toCents(129.9)).toBe(12990);
  expect(toCents(0)).toBe(0);
  expect(toCents(undefined)).toBeUndefined();
  expect(toCents(null)).toBeUndefined();
});

test("a category is shown with its name and description and without its id", () => {
  const view = categoryView(categories[0]);

  expect(view).toEqual({
    name: "Outdoor",
    description: "Weatherproof gear and clothing for outside",
  });
  expect(view).not.toHaveProperty("id");
  expect(JSON.stringify(view)).not.toContain(categories[0].id);
});

test("a product is shown with a number, names, numeric values and all offers sorted cheapest first", () => {
  expect(productView(7, jacket)).toEqual({
    product: 7,
    name: "Rain Jacket",
    brand: "Acme",
    description: "Waterproof jacket",
    tags: ["rain"],
    attributes: { waterproof: true },
    variants: [
      {
        name: "Navy / M",
        attributes: { color: "navy", size: "M" },
        offers: [
          {
            id: "o-navy-m-gone",
            vendor: "Acme",
            price: 9990,
            shippingCost: 490,
            freeShippingThreshold: 15000,
            deliveryDays: { min: 2, max: 4 },
            stock: "NO",
          },
          {
            id: "o-navy-m-nord",
            vendor: "Nordic Gear",
            price: 11990,
            shippingCost: 490,
            freeShippingThreshold: 15000,
            deliveryDays: { min: 2, max: 4 },
            stock: "LITTLE",
          },
          {
            id: "o-navy-m-acme",
            vendor: "Acme Outdoor",
            price: 12990,
            shippingCost: 490,
            freeShippingThreshold: 15000,
            deliveryDays: { min: 2, max: 4 },
            stock: "ALOT",
          },
        ],
      },
      {
        name: "Navy / L",
        attributes: { color: "navy", size: "L" },
        offers: [
          {
            id: "o-navy-l-acme",
            vendor: "Acme Outdoor",
            price: 12990,
            shippingCost: 490,
            freeShippingThreshold: 15000,
            deliveryDays: { min: 2, max: 4 },
            stock: "NO",
          },
        ],
      },
      {
        name: "Red / M",
        attributes: { color: "red", size: "M" },
        offers: [
          expect.objectContaining({
            id: "o-red-m-acme",
            vendor: "Acme Outdoor",
          }),
          expect.objectContaining({ id: "o-red-m-short", vendor: "Acme" }),
        ],
      },
    ],
  });
});

test("a product keeps offer ids for the UI, omits other ids and empty brand, and never leaks offer ids to the model", () => {
  const view = productView(1, mug);
  const text = JSON.stringify(view);

  expect(view).not.toHaveProperty("brand");
  expect(view.variants[0]?.offers[0]).toEqual({
    id: "o-mug",
    vendor: "Nordic Gear",
    price: 1200,
    shippingCost: 490,
    freeShippingThreshold: 15000,
    deliveryDays: { min: 2, max: 4 },
    stock: "ALOT",
  });
  for (const hidden of ["p-mug", "v-white", "v-nord", "EUR", "sku"])
    expect(text).not.toContain(hidden);
  expect(JSON.stringify(modelSearchOutput({ products: [view] }))).not.toContain(
    "o-mug",
  );

  const quick = {
    ...mug,
    variants: [
      {
        ...mug.variants[0],
        offers: [
          {
            ...mug.variants[0].offers[0],
            freeShippingThreshold: undefined,
            deliveryDays: { min: 1, max: 1 },
          },
        ],
      },
    ],
  };
  const [quickOffer] = productView(1, quick).variants[0].offers;
  expect(quickOffer?.deliveryDays).toEqual({ min: 1, max: 1 });
  expect(quickOffer).not.toHaveProperty("freeShippingThreshold");
});

test("a price range needs one offer that satisfies both bounds regardless of stock", () => {
  expect(hasOfferWithin(jacket, 11000, 12000)).toBe(true);
  expect(hasOfferWithin(jacket, 15000)).toBe(false);
  // The sold-out offer for €99.90 counts so out-of-stock offers still appear in chat.
  expect(hasOfferWithin(jacket, 0, 10000)).toBe(true);
  expect(hasOfferWithin(soldOut)).toBe(true);
  expect(hasOfferWithin(mug)).toBe(true);
});

test("words ignore case, order and separators", () => {
  expect(words("Navy / M")).toEqual(["navy", "m"]);
  expect(words(" M,navy ")).toEqual(["m", "navy"]);
  expect(words("9.5 Wide")).toEqual(["9.5", "wide"]);
});

test.each(["Navy / M", "navy m", "M NAVY", "m, navy"])(
  "the variant %s is found by its name in any order",
  (query) => {
    expect(valueOf(resolveVariant(jacket, query)).id).toBe("v-navy-m");
  },
);

test("a variant is found by one attribute value when that is unique", () => {
  expect(valueOf(resolveVariant(jacket, "red")).id).toBe("v-red-m");
  expect(valueOf(resolveVariant(jacket, "RED M")).id).toBe("v-red-m");
});

test("without a name the only variant that can be bought is taken", () => {
  expect(valueOf(resolveVariant(mug, undefined)).id).toBe("v-white");
  expect(valueOf(resolveVariant(mug, null)).id).toBe("v-white");
  const single = {
    ...jacket,
    variants: [jacket.variants[0], jacket.variants[1]],
  };
  expect(valueOf(resolveVariant(single, " ")).id).toBe("v-navy-m");
});

test("an unclear variant lists the variants that can be bought", () => {
  expect(errorOf(resolveVariant(jacket, undefined))).toBe(
    'Which variant of Rain Jacket? Variants: "Navy / M", "Red / M".',
  );
  expect(errorOf(resolveVariant(jacket, "M"))).toBe(
    '"M" fits several variants of Rain Jacket: "Navy / M", "Red / M".',
  );
  expect(errorOf(resolveVariant(jacket, "green"))).toBe(
    'Rain Jacket has no variant "green". Variants: "Navy / M", "Red / M".',
  );
});

test("a sold-out variant and a sold-out product say so", () => {
  expect(errorOf(resolveVariant(jacket, "Navy / L"))).toBe(
    "Rain Jacket (Navy / L) is sold out.",
  );
  expect(errorOf(resolveVariant(soldOut, undefined))).toBe("Gone is sold out.");
});

test("an exact variant name wins over a longer name that contains it", () => {
  const product = {
    ...mug,
    variants: [
      { ...mug.variants[0], id: "a", name: "M", attributes: {} },
      { ...mug.variants[0], id: "b", name: "M / Navy", attributes: {} },
    ],
  };
  expect(valueOf(resolveVariant(product, "m")).id).toBe("a");
  expect(valueOf(resolveVariant(product, "m navy")).id).toBe("b");
});

const navyM = jacket.variants[0];

test("an offer is found by part of the vendor name, in any case", () => {
  expect(valueOf(resolveOffer(navyM, "nordic")).id).toBe("o-navy-m-nord");
  expect(valueOf(resolveOffer(navyM, "ACME OUT")).id).toBe("o-navy-m-acme");
});

test("an exact vendor name wins over a longer one that contains it", () => {
  const red = jacket.variants[2];
  expect(valueOf(resolveOffer(red, "Acme")).id).toBe("o-red-m-short");
  expect(valueOf(resolveOffer(red, "Acme Outdoor")).id).toBe("o-red-m-acme");
});

test("without a vendor the cheapest offer in stock is taken", () => {
  expect(valueOf(resolveOffer(navyM, undefined)).id).toBe("o-navy-m-nord");
  expect(valueOf(resolveOffer(navyM, null)).id).toBe("o-navy-m-nord");
});

test("an unknown vendor lists the vendors of the variant", () => {
  expect(errorOf(resolveOffer(navyM, "Zalando"))).toBe(
    'Navy / M is not sold by "Zalando". Vendors: "Acme Outdoor", "Nordic Gear", "Acme".',
  );
});

test("a vendor without stock is named in the error", () => {
  expect(errorOf(resolveOffer(navyM, "outdoor"))).toBeUndefined();
  expect(errorOf(resolveOffer(navyM, "acme"))).toBe(
    'Navy / M is sold out at "Acme".',
  );
  const gone = jacket.variants[1];
  expect(errorOf(resolveOffer(gone, "acme"))).toBe(
    'Navy / L is sold out at "Acme Outdoor".',
  );
  expect(errorOf(resolveOffer(gone, undefined))).toBe("Navy / L is sold out.");
});

test("only objects with an error text are errors", () => {
  expect(isShopError({ error: "No product 3." })).toBe(true);
  expect(isShopError({ lines: [] })).toBe(false);
  expect(isShopError({ error: 3 })).toBe(false);
  expect(isShopError(null)).toBe(false);
  expect(isShopError("error")).toBe(false);
});

test("the offers inside a price range are kept and empty variants go", () => {
  const ranged = withinRange(jacket, { min: 12000, max: 13000 });

  expect(ranged.variants.map(({ name }) => name)).toEqual([
    "Navy / M",
    "Navy / L",
  ]);
  expect(ranged.variants[0]?.offers.map(({ id }) => id)).toEqual([
    "o-navy-m-acme",
  ]);
  expect(withinRange(jacket)).toEqual(jacket);
});

test("matching variants prefers the exact name over a longer one", () => {
  const shirt = {
    ...mug,
    variants: [
      { ...mug.variants[0], name: "Light Blue", attributes: {} },
      { ...mug.variants[0], name: "Blue", attributes: {} },
    ],
  };
  expect(matchVariants(shirt, ["blue"]).map(({ name }) => name)).toEqual([
    "Blue",
  ]);
  expect(matchVariants(shirt, ["light"]).map(({ name }) => name)).toEqual([
    "Light Blue",
  ]);
});

test("the model view drops tags, repeated attributes, free shipping and identical offers", () => {
  const base = productView(3, jacket);
  const nordicOffer = base.variants[0].offers[1];
  const product = {
    ...base,
    variants: [
      {
        name: "Navy / M",
        attributes: { color: "navy", size: "M", gender: "unisex" },
        offers: [
          { ...nordicOffer, shippingCost: 0 },
          { ...nordicOffer, id: "o-dup", shippingCost: 0 },
        ],
      },
    ],
  };

  const { value } = modelSearchOutput({ products: [product] });
  const [shown] = (value as { products: Record<string, unknown>[] }).products;

  expect(shown).not.toHaveProperty("tags");
  expect(shown).toMatchObject({
    variants: [
      {
        name: "Navy / M",
        attributes: { gender: "unisex" },
        offers: ["Nordic Gear €119.90, 2–4 days, few left"],
      },
    ],
  });
  expect(JSON.stringify(shown)).not.toContain(nordicOffer.id);
  expect(JSON.stringify(shown)).not.toContain("o-dup");
});

test("an offer text names the shipping, the free shipping limit, low stock, and out of stock", () => {
  const product = productView(1, jacket);
  const { value } = modelSearchOutput({ products: [product] });
  const [shown] = (
    value as { products: { variants: { name: string; offers: string[] }[] }[] }
  ).products;

  expect(shown?.variants[0]?.offers).toEqual([
    "Acme €99.90, shipping €4.90 (free from €150.00), 2–4 days, out of stock",
    "Nordic Gear €119.90, shipping €4.90 (free from €150.00), 2–4 days, few left",
    "Acme Outdoor €129.90, shipping €4.90 (free from €150.00), 2–4 days",
  ]);
  expect(shown?.variants[1]).toEqual({
    name: "Navy / L",
    offers: [
      "Acme Outdoor €129.90, shipping €4.90 (free from €150.00), 2–4 days, out of stock",
    ],
  });
  expect(JSON.stringify(value)).not.toContain("o-navy-m-");
});

test("an error and a message pass through the model view", () => {
  expect(modelSearchOutput({ error: "bad" })).toEqual({
    type: "json",
    value: { error: "bad" },
  });
  expect(modelSearchOutput({ products: [], message: "none" }).value).toEqual({
    products: [],
    message: "none",
  });
});

function seedLike(priceStep: number) {
  const sizes = ["S", "M", "L"];
  const colors = ["Navy", "Black"];
  return Array.from({ length: 5 }, (_, index) => ({
    ...jacket,
    id: `p${index}`,
    name: `JKU Campus Rain Jacket Premium Edition ${index}`,
    description:
      "Lightweight waterproof jacket with taped seams and a packable hood, made for long walks between the lecture halls",
    tags: ["rain", "outdoor", "student", "waterproof"],
    attributes: { material: "polyester", season: "autumn", fit: "regular" },
    variants: colors.flatMap((color, c) =>
      sizes.map((size, z) => {
        const step = (c * sizes.length + z) * priceStep;
        return {
          ...jacket.variants[0],
          id: `${color}${size}${index}`,
          name: `${color} / ${size}`,
          attributes: { color: color.toLowerCase(), size, gender: "unisex" },
          offers: [
            offer(`a${color}${size}${index}`, "v-acme", 12990 + step),
            offer(`b${color}${size}${index}`, "v-nord", 11990 + step, "LITTLE"),
            offer(`c${color}${size}${index}`, "v-acme-short", 12490 + step),
          ],
        };
      }),
    ),
  }));
}

const sizeOf = (priceStep: number) => {
  const products = seedLike(priceStep).map((product, index) =>
    productView(index + 1, product),
  );
  return {
    full: JSON.stringify({ products }).length,
    compact: JSON.stringify(modelSearchOutput({ products }).value).length,
  };
};

// About 3.5 characters per token.
test("five seed-like products with the same offers per variant stay below 950 tokens", () => {
  const { full, compact } = sizeOf(0);

  expect(compact).toBeLessThan(3_300);
  expect(compact).toBeLessThan(full * 0.3);
});

test("five seed-like products whose every variant has its own prices stay below 2,700 tokens", () => {
  // The worst case: 5 products × 6 variants × 3 offers, nothing to merge.
  const { full, compact } = sizeOf(100);

  expect(compact).toBeLessThan(9_500);
  expect(compact).toBeLessThan(full * 0.6);
});

test("variants with the same offers and attributes are listed once with all their names", () => {
  const same = offer("x", "v-nord", 1200);
  const product = {
    ...mug,
    variants: ["S", "M", "L"].map((size) => ({
      ...mug.variants[0],
      id: size,
      name: `White / ${size}`,
      attributes: { size },
      offers: size === "L" ? [offer("y", "v-nord", 1500)] : [same],
    })),
  };

  const { value } = modelSearchOutput({
    products: [productView(1, product)],
  });

  expect(
    (value as { products: { variants: unknown[] }[] }).products[0]?.variants,
  ).toEqual([
    {
      names: ["White / S", "White / M"],
      offers: [
        "Nordic Gear €12.00, shipping €4.90 (free from €150.00), 2–4 days",
      ],
    },
    {
      name: "White / L",
      offers: [
        "Nordic Gear €15.00, shipping €4.90 (free from €150.00), 2–4 days",
      ],
    },
  ]);
});

test("attributes that every variant has are said once for the product", () => {
  const sizes = ["42", "43", "44"];
  const shoe = {
    ...mug,
    attributes: { sole: "rubber" },
    variants: sizes.map((size) => ({
      ...mug.variants[0],
      id: size,
      name: `EU ${size}`,
      attributes: { size, color: "Black/Green", gender: "unisex" },
      offers: [offer(size, "v-nord", 10000 + Number(size))],
    })),
  };

  const { value } = modelSearchOutput({
    products: [productView(1, shoe)],
  });
  const [shown] = (value as { products: Record<string, unknown>[] }).products;

  expect(shown).toMatchObject({
    attributes: { color: "Black/Green", gender: "unisex", sole: "rubber" },
  });
  const text = JSON.stringify(shown);
  expect(text.match(/Black\/Green/g)).toHaveLength(1);
  expect(text).not.toContain('"size"');
});

test("one delivery day reads day, more read days", () => {
  const quick = (min: number, max: number) => ({
    ...mug,
    variants: [
      {
        ...mug.variants[0],
        offers: [{ ...mug.variants[0].offers[0], deliveryDays: { min, max } }],
      },
    ],
  });
  const text = (min: number, max: number) =>
    JSON.stringify(
      modelSearchOutput({ products: [productView(1, quick(min, max))] }).value,
    );

  expect(text(1, 1)).toContain('1 day"');
  expect(text(1, 1)).not.toContain("1 days");
  expect(text(2, 4)).toContain("2–4 days");
});

test("a seed-like shoe with seven sizes needs about 1,500 characters for the model", () => {
  const sizes = [38, 39, 40, 41, 42, 43, 44];
  const shoe = {
    ...mug,
    name: "Trail Runner GTX Campus Edition",
    description:
      "Grippy trail shoes with a waterproof membrane, made for muddy paths around the campus lake",
    tags: ["shoes", "trail", "outdoor"],
    attributes: {},
    variants: sizes.map((size) => ({
      ...mug.variants[0],
      id: `${size}`,
      name: `EU ${size}`,
      attributes: { size, color: "Black/Green", gender: "unisex" },
      offers: [
        offer(`a${size}`, "v-acme", 9990 + size * 10),
        offer(`b${size}`, "v-nord", 10990 + size * 10, "LITTLE"),
      ],
    })),
  };

  const view = JSON.stringify(
    modelSearchOutput({ products: [productView(1, shoe)] }).value,
  );

  expect(view.length).toBeLessThan(1_700);
});

test("a shared variant attribute that the product has with another value stays on the variants", () => {
  const product = {
    ...mug,
    attributes: { color: "mixed" },
    variants: ["S", "M"].map((size) => ({
      ...mug.variants[0],
      id: size,
      name: `Pack ${size}`,
      attributes: { color: "red", pack: "box" },
      offers: [offer(size, "v-nord", 1000)],
    })),
  };

  const { value } = modelSearchOutput({
    products: [productView(1, product)],
  });
  const [shown] = (value as { products: Record<string, unknown>[] }).products;

  expect(shown).toMatchObject({
    attributes: { color: "mixed", pack: "box" },
    variants: [{ names: ["Pack S", "Pack M"], attributes: { color: "red" } }],
  });
});

const response = (
  overrides: Partial<ValidateResponse> = {},
): ValidateResponse => ({
  valid: true,
  issues: [],
  shipments: [
    {
      vendorId: "v-nord",
      vendorName: "Nordic Gear",
      warehouseId: "w",
      items: [
        {
          offerId: "o1",
          productId: "p-mug",
          variantId: "v",
          productName: "Mug",
          variantName: "White",
          quantity: 2,
          unitPrice: 1200,
          lineTotal: 2400,
          maxQuantity: 9999,
        },
      ],
      itemsSubtotal: 2400,
      shippingCost: 295,
      freeShippingMissing: 1500,
      packageTax: 300,
      deliveryDays: { min: 1, max: 2 },
    },
    {
      vendorId: "v-acme",
      vendorName: "Acme Outdoor",
      warehouseId: "w",
      items: [],
      itemsSubtotal: 5000,
      shippingCost: 0,
      freeShippingMissing: 0,
      packageTax: 0,
      deliveryDays: { min: 3, max: 3 },
    },
  ],
  totals: { items: 7400, shipping: 595, discount: 0, grand: 7995 },
  deliveryDays: { min: 3, max: 3 },
  packageCount: 2,
  ...overrides,
});

test("the cart is shown with vendor names, product numbers and numeric amounts", () => {
  const view = cartView(response(), () => 4);

  expect(view).toEqual({
    valid: true,
    shipments: [
      {
        vendor: "Nordic Gear",
        items: [
          {
            product: 4,
            name: "Mug",
            variant: "White",
            price: 1200,
            quantity: 2,
            total: 2400,
          },
        ],
        subtotal: 2400,
        shippingCost: 295,
        freeShippingMissing: 1500,
        packageTax: 300,
        deliveryDays: { min: 1, max: 2 },
      },
      {
        vendor: "Acme Outdoor",
        items: [],
        subtotal: 5000,
        shippingCost: 0,
        deliveryDays: { min: 3, max: 3 },
      },
    ],
    totals: {
      items: 7400,
      shippingAndPackageTax: 595,
      grand: 7995,
    },
    deliveryDays: { min: 3, max: 3 },
    packageCount: 2,
    issues: [],
  });
  expect(JSON.stringify(view)).not.toContain("o1");
  expect(JSON.stringify(view)).not.toContain("v-nord");
});

test("an issue names the product number and name instead of the offer id", () => {
  const view = cartView(
    response({
      valid: false,
      issues: [
        {
          code: "OUT_OF_STOCK",
          message:
            "Insufficient stock for offer o1: requested 20, available LITTLE",
          offerId: "o1",
        },
        {
          code: "OFFER_NOT_FOUND",
          message: "Offer zzz not found",
          offerId: "zzz",
        },
      ],
    }),
    () => 4,
  );

  expect(view.valid).toBe(false);
  expect(view.issues).toEqual([
    "Insufficient stock for offer #4 Mug (White): requested 20, available LITTLE",
    "Offer zzz not found",
  ]);
});

test("a cart without shipments has no delivery time", () => {
  const view = cartView(
    response({ shipments: [], deliveryDays: null, packageCount: 0 }),
    () => 1,
  );

  expect(view).not.toHaveProperty("deliveryDays");
  expect(view.shipments).toEqual([]);
});

test("an issue with server product metadata names the product even when absent from shipments", () => {
  const assigned: string[] = [];
  const view = cartView(
    response({
      valid: false,
      shipments: [],
      issues: [
        {
          code: "OUT_OF_STOCK",
          message:
            "Insufficient stock for offer o-gone: requested 1, available NO",
          offerId: "o-gone",
          productId: "p-gone",
          productName: "Rain Jacket",
          variantName: "Navy / L",
          vendorName: "Acme Outdoor",
          maxQuantity: 0,
        },
      ],
    }),
    (id) => {
      assigned.push(id);
      return 3;
    },
  );

  expect(assigned).toEqual(["p-gone"]);
  expect(view.issues).toEqual([
    "Insufficient stock for offer #3 Rain Jacket (Navy / L): requested 1, available NO",
  ]);
  expect(JSON.stringify(view)).not.toContain("o-gone");
});

test("modelCartOutput compacts cart results, errors, empty carts and actions", () => {
  expect(modelCartOutput({ error: "No product 9." })).toEqual({
    type: "json",
    value: { error: "No product 9." },
  });

  const view = cartView(response(), () => 4);
  expect(
    modelCartOutput({ action: "Added 2 × Mug (White, Nordic Gear).", ...view }),
  ).toEqual({
    type: "json",
    value: {
      action: "Added 2 × Mug (White, Nordic Gear).",
      cart: ["#4 Mug (White, Nordic Gear) ×2 = €24.00"],
      shipments: [
        "Nordic Gear: shipping €2.95 (free in €15.00), package tax €3.00, 1–2 days",
        "Acme Outdoor: shipping free, 3 days",
      ],
      totals: "items €74.00, shipping+tax €5.95, grand €79.95",
      delivery: "3 days (2 packages)",
    },
  });

  const empty = cartView(
    response({
      shipments: [],
      totals: { items: 0, shipping: 0, discount: 0, grand: 0 },
      deliveryDays: null,
      packageCount: 0,
    }),
    () => 1,
  );
  expect(modelCartOutput(empty)).toEqual({
    type: "json",
    value: { cart: [] },
  });
});

test("formatCartContext lists items and issues, and says empty for an empty cart", () => {
  const empty = cartView(
    response({ shipments: [], deliveryDays: null, packageCount: 0 }),
    () => 1,
  );
  expect(formatCartContext(empty)).toBe("Current cart: empty.");

  const view = cartView(
    response({
      valid: false,
      issues: [
        {
          code: "OUT_OF_STOCK",
          message:
            "Insufficient stock for offer o-gone: requested 1, available NO",
          offerId: "o-gone",
          productId: "p-gone",
          productName: "Gone",
          variantName: "One",
          vendorName: "Acme Outdoor",
          maxQuantity: 0,
        },
      ],
    }),
    (id) => (id === "p-mug" ? 1 : 2),
  );
  expect(formatCartContext(view)).toBe(
    [
      "Current cart:",
      "- #1 Mug (White, Nordic Gear) ×2",
      "- Issue: Insufficient stock for offer #2 Gone (One): requested 1, available NO",
    ].join("\n"),
  );
});
