import { asSchema } from "ai";
import { expect, test, vi } from "vitest";
import {
  comparisonOf,
  modelCompareOutput,
  productView,
  type ProductView,
} from "@/agent/views";
import { createShopTools } from "@/agent/tools";
import { jacket, mug, offer } from "../../support/shop-fixtures";

vi.mock("server-only", () => ({}));

const view = (
  product: number,
  offers: ReturnType<typeof offer>[],
  attributes: ProductView["attributes"] = {},
  variantAttributes: ProductView["attributes"] = { color: "black" },
): ProductView =>
  productView(product, {
    ...mug,
    name: `Product ${product}`,
    attributes,
    variants: [
      {
        ...mug.variants[0],
        name: "One",
        attributes: variantAttributes,
        offers,
      },
    ],
  });

const at = (
  price: number,
  stock: "NO" | "LITTLE" | "ALOT",
  min = 2,
  max = 4,
  vendor = "v-nord",
) => ({
  ...offer(`o${price}${stock}${min}${vendor}`, vendor, price, stock),
  deliveryDays: { min, max },
});

/** A product with one variant per value of one attribute. */
const withValues = (
  product: number,
  key: string,
  values: (string | number)[],
  attributes: ProductView["attributes"] = {},
): ProductView =>
  productView(product, {
    ...mug,
    name: `Product ${product}`,
    attributes,
    variants: values.map((value) => ({
      ...mug.variants[0],
      id: `${product}-${value}`,
      name: `${value}`,
      attributes: { [key]: value },
      offers: [at(1000, "ALOT")],
    })),
  });

test("the cheapest and fastest product have the lowest price and the earliest delivery of their offer", () => {
  const { products, cheapest, fastest } = comparisonOf([
    view(1, [at(2000, "ALOT", 3, 5)]),
    view(2, [at(1500, "NO", 1, 1), at(2500, "LITTLE", 1, 2)]),
    view(3, [at(1800, "ALOT", 2, 4)]),
  ]);

  expect(cheapest).toEqual([3]);
  expect(fastest).toEqual([2]);
  expect(products.map(({ offer: best }) => best?.price)).toEqual([
    2000, 2500, 1800,
  ]);
});

test("price, shipping, delivery and vendor of a product are one offer, the cheapest in stock", () => {
  const { products, fastest } = comparisonOf([
    view(1, [
      at(1500, "ALOT", 1, 2, "v-nord"),
      at(1000, "ALOT", 5, 7, "v-acme"),
    ]),
    view(2, [at(1200, "ALOT", 3, 4)]),
  ]);

  expect(products[0]?.offer).toMatchObject({
    vendor: "Acme Outdoor",
    price: 1000,
    deliveryDays: { min: 5, max: 7 },
  });
  // The 1–2 days of the dearer offer do not count for product 1.
  expect(fastest).toEqual([2]);
});

test("on equal prices the faster offer is the one of the product", () => {
  const { products } = comparisonOf([
    view(1, [
      at(1000, "ALOT", 5, 7, "v-acme"),
      at(1000, "ALOT", 1, 2, "v-nord"),
    ]),
    view(2, [at(1200, "ALOT")]),
  ]);

  expect(products[0]?.offer).toMatchObject({
    vendor: "Nordic Gear",
    deliveryDays: { min: 1, max: 2 },
  });
});

test("the fastest delivery has the earliest latest day, then the earliest first day", () => {
  const { fastest } = comparisonOf([
    view(1, [at(1000, "ALOT", 1, 3)]),
    view(2, [at(1000, "ALOT", 2, 2)]),
    view(3, [at(1000, "ALOT", 1, 2)]),
  ]);

  expect(fastest).toEqual([3]);
});

test("a tie for the lowest price or the fastest delivery names every product that ties", () => {
  const { cheapest, fastest } = comparisonOf([
    view(1, [at(1000, "ALOT", 2, 3)]),
    view(2, [at(1000, "ALOT", 2, 3)]),
    view(3, [at(1500, "ALOT", 2, 3)]),
  ]);

  expect(cheapest).toEqual([1, 2]);
  expect(fastest).toEqual([1, 2, 3]);
});

test("a product with only out-of-stock offers has no offer, and one product alone is not best", () => {
  const { products, cheapest, fastest } = comparisonOf([
    view(1, [at(100, "NO", 1, 1)]),
    view(2, [at(9000, "ALOT", 5, 9)]),
  ]);

  expect(products[0]).toMatchObject({
    offer: undefined,
    stock: "NO",
    variants: 1,
    variantsInStock: 0,
  });
  expect(cheapest).toEqual([]);
  expect(fastest).toEqual([]);
});

test("stock counts the variants in stock and few left only when no offer has a lot", () => {
  const { products } = comparisonOf([
    productView(1, jacket),
    view(2, [at(100, "LITTLE")]),
  ]);

  expect(products[0]).toMatchObject({
    stock: "ALOT",
    variants: 3,
    variantsInStock: 2,
  });
  expect(products[1]).toMatchObject({ stock: "LITTLE", variantsInStock: 1 });
});

test("attributes with the same text for all products are shared, the others differ", () => {
  const { shared, differing } = comparisonOf([
    view(1, [at(100, "ALOT")], { material: "wool", fit: "slim" }),
    view(2, [at(100, "ALOT")], {
      material: "wool",
      fit: "wide",
      waterproof: true,
    }),
  ]);

  expect(shared).toEqual([
    ["material", "wool"],
    ["color", "black"],
  ]);
  expect(differing).toEqual([
    { key: "fit", values: ["slim", "wide"] },
    { key: "waterproof", values: [undefined, "Yes"] },
  ]);
});

test("a product without its own value lists the values of its variants, a few of them", () => {
  const { shared, differing } = comparisonOf([
    withValues(1, "storage", ["128GB"]),
    withValues(2, "storage", ["64GB"]),
    withValues(3, "storage", ["64GB", "128GB", "256GB"]),
  ]);

  expect(shared).toEqual([]);
  expect(differing).toEqual([
    { key: "storage", values: ["128GB", "64GB", "64GB, 128GB, 256GB"] },
  ]);

  const sizes = comparisonOf([
    withValues(1, "size", [38, 39, 40, 41, 42, 43, 44]),
    withValues(2, "size", [38, 39, 40], { size: "One size" }),
  ]);
  expect(sizes.differing).toEqual([
    { key: "size", values: ["38, 39, 40, 41 +3 more", "One size"] },
  ]);
});

test("products with the same variant values share them", () => {
  const { shared, differing } = comparisonOf([
    productView(1, jacket),
    withValues(2, "color", ["navy", "red"], { waterproof: true }),
  ]);

  expect(shared).toEqual([
    ["waterproof", "Yes"],
    ["color", "navy, red"],
  ]);
  expect(differing).toEqual([{ key: "size", values: ["M, L", undefined] }]);
});

test("variant values are listed in a fixed order, whatever order the variants came in", () => {
  const { differing } = comparisonOf([
    withValues(1, "size", ["L", "M", "XXL", "XL", "S"]),
    withValues(2, "size", ["XXL", "XL", "XS", "M", "L", "S", "XXS"]),
    withValues(3, "storage", ["1TB", "256GB", "512GB"]),
  ]);

  expect(differing).toEqual([
    {
      key: "size",
      values: ["S, M, L, XL, XXL", "XXS, XS, S, M +3 more", undefined],
    },
    { key: "storage", values: [undefined, undefined, "256GB, 512GB, 1TB"] },
  ]);
});

test("products with the same options in another order share them", () => {
  const { shared, differing } = comparisonOf([
    withValues(1, "storage", ["256GB", "128GB", "512GB"]),
    withValues(2, "storage", ["512GB", "256GB", "128GB"]),
  ]);

  expect(shared).toEqual([["storage", "128GB, 256GB, 512GB"]]);
  expect(differing).toEqual([]);
});

test("up to five values are all shown, more are cut after four, and equality uses all of them", () => {
  const five = comparisonOf([
    withValues(1, "size", [38, 39, 40, 41, 42]),
    withValues(2, "size", [42, 41, 40, 39, 38]),
  ]);
  expect(five.shared).toEqual([["size", "38, 39, 40, 41, 42"]]);

  const six = comparisonOf([
    withValues(1, "size", [38, 39, 40, 41, 42, 43]),
    withValues(2, "size", [38, 39, 40, 41, 42, 44]),
  ]);
  expect(six.shared).toEqual([]);
  expect(six.differing).toEqual([
    {
      key: "size",
      values: ["38, 39, 40, 41 +2 more", "38, 39, 40, 41 +2 more"],
    },
  ]);
});

test("the model reads one offer per product with price, shipping, delivery and vendor", () => {
  const output = modelCompareOutput({
    products: [
      productView(1, jacket),
      view(2, [at(1200, "LITTLE", 1, 1)], { fit: "slim" }),
    ],
  });

  expect(output).toEqual({
    type: "json",
    value: {
      compared: [
        {
          product: 1,
          name: "Rain Jacket",
          brand: "Acme",
          cheapestOffer: {
            vendor: "Nordic Gear",
            price: "€119.90",
            shipping: "€4.90 shipping · free from €150.00",
            delivery: "2–4 days",
          },
          stock: "2 of 3 variants in stock",
          attributes: {
            waterproof: "Yes",
            color: "navy, red",
            size: "M, L",
          },
        },
        {
          product: 2,
          name: "Product 2",
          cheapestOffer: {
            vendor: "Nordic Gear",
            price: "€12.00",
            shipping: "€4.90 shipping · free from €150.00",
            delivery: "1 day",
          },
          stock: "1 of 1 variant in stock, few left",
          attributes: { fit: "slim", color: "black" },
        },
      ],
      cheapestProduct: "#2",
      fastestProduct: "#2",
      note: expect.stringContaining("do not repeat") as string,
    },
  });
});

test("the model reads a tie as a tie and nothing when only one product has an offer", () => {
  const tie = modelCompareOutput({
    products: [
      view(1, [at(100, "ALOT")]),
      view(2, [at(100, "ALOT")]),
      view(3, [at(300, "ALOT", 1, 1)]),
    ],
  }).value;
  expect(tie).toMatchObject({
    cheapestProduct: "tie: #1, #2",
    fastestProduct: "#3",
  });

  const alone = modelCompareOutput({
    products: [view(1, [at(100, "NO")]), view(2, [at(200, "ALOT")])],
  }).value;
  expect(JSON.stringify(alone)).toContain('"stock":"out of stock"');
  expect(alone).toMatchObject({ shared: { color: "black" } });
  expect(alone).toHaveProperty("note");
  expect(alone).not.toHaveProperty("cheapestProduct");
  expect(alone).not.toHaveProperty("fastestProduct");
});

test("an error passes through the model view", () => {
  expect(modelCompareOutput({ error: "No product 9." })).toEqual({
    type: "json",
    value: { error: "No product 9." },
  });
});

test("four seed-like products with seven variants need about 1,500 characters for the model", () => {
  const sizes = [38, 39, 40, 41, 42, 43, 44];
  const shoes = [
    "Trail Runner",
    "City Sneaker",
    "Alpine Boot",
    "Court Pro",
  ].map((name, index) =>
    productView(index + 1, {
      ...mug,
      name: `${name} GTX Campus Edition`,
      brand: "Northwind Outdoor",
      description:
        "Grippy shoes with a waterproof membrane, made for muddy paths around the campus lake",
      tags: ["shoes", "trail", "outdoor"],
      attributes: { waterproof: index % 2 === 0, material: "mesh" },
      variants: sizes.map((size) => ({
        ...mug.variants[0],
        id: `${index}-${size}`,
        name: `EU ${size}`,
        attributes: { size, color: "Black/Green", gender: "unisex" },
        offers: [
          offer(`a${index}${size}`, "v-acme", 9990 + index * 500 + size),
          offer(`b${index}${size}`, "v-nord", 10990 + size, "LITTLE"),
        ],
      })),
    }),
  );

  const full = JSON.stringify({ products: shoes }).length;
  const compact = JSON.stringify(
    modelCompareOutput({ products: shoes }).value,
  ).length;

  expect(compact).toBeLessThan(1_600);
  expect(compact).toBeLessThan(full * 0.15);
});

test("the tool takes two to four whole product numbers", async () => {
  const { compareProducts } = createShopTools({} as never);
  const schema = asSchema(compareProducts.inputSchema);
  const accepts = async (products: unknown) =>
    (await schema.validate?.({ products }))?.success;

  expect(compareProducts.description).toContain("comparison card");
  expect(await accepts([2, 3])).toBe(true);
  expect(await accepts([1, 2, 3, 4])).toBe(true);
  expect(await accepts([1])).toBe(false);
  expect(await accepts([1, 2, 3, 4, 5])).toBe(false);
  expect(await accepts([1, 2.5])).toBe(false);
  expect(await accepts([0, 2])).toBe(false);
  expect(await accepts(["2", "3"])).toBe(false);
  expect(await accepts(undefined)).toBe(false);
});
