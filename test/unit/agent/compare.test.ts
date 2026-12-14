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
) => ({
  ...offer(`o${price}${stock}${min}`, "v-nord", price, stock),
  deliveryDays: { min, max },
});

test("the cheapest and fastest product are the ones with the lowest in-stock price and delivery", () => {
  const { products, cheapest, fastest } = comparisonOf([
    view(1, [at(2000, "ALOT", 3, 5)]),
    view(2, [at(1500, "NO", 1, 1), at(2500, "LITTLE", 1, 2)]),
    view(3, [at(1800, "ALOT", 2, 4)]),
  ]);

  expect(cheapest).toBe(3);
  expect(fastest).toBe(2);
  expect(products.map(({ offer: best }) => best?.price)).toEqual([
    2000, 2500, 1800,
  ]);
  expect(products.map(({ delivery }) => delivery)).toEqual([
    { min: 3, max: 5 },
    { min: 1, max: 2 },
    { min: 2, max: 4 },
  ]);
});

test("a tie for the lowest price or the fastest delivery names no winner", () => {
  const { cheapest, fastest } = comparisonOf([
    view(1, [at(1000, "ALOT", 2, 3)]),
    view(2, [at(1000, "ALOT", 2, 3)]),
    view(3, [at(1500, "ALOT", 2, 3)]),
  ]);

  expect(cheapest).toBeUndefined();
  expect(fastest).toBeUndefined();
});

test("a product with only out-of-stock offers has no price or delivery and is never best", () => {
  const { products, cheapest, fastest } = comparisonOf([
    view(1, [at(100, "NO", 1, 1)]),
    view(2, [at(9000, "ALOT", 5, 9)]),
  ]);

  expect(products[0]).toMatchObject({
    offer: undefined,
    delivery: undefined,
    stock: "NO",
    variants: 1,
    variantsInStock: 0,
  });
  expect(cheapest).toBe(2);
  expect(fastest).toBe(2);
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

test("attributes with one value for all products are shared, the others differ", () => {
  const { shared, differing } = comparisonOf([
    view(1, [at(100, "ALOT")], { material: "wool", fit: "slim" }),
    view(2, [at(100, "ALOT")], {
      material: "wool",
      fit: "wide",
      waterproof: true,
    }),
  ]);

  expect(shared).toEqual([
    ["color", "black"],
    ["material", "wool"],
  ]);
  expect(differing).toEqual([
    { key: "fit", values: ["slim", "wide"] },
    { key: "waterproof", values: [undefined, true] },
  ]);
});

test("what the variants of a product share counts as its attributes, the size does not", () => {
  const { shared, differing } = comparisonOf([
    productView(1, jacket),
    view(2, [at(100, "ALOT")], {}, { size: "M", gender: "unisex" }),
  ]);

  expect(shared).toEqual([]);
  expect(differing).toEqual([
    { key: "waterproof", values: [true, undefined] },
    { key: "gender", values: [undefined, "unisex"] },
  ]);
});

test("the model reads prices, delivery, stock and only the differing attributes", () => {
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
          from: "€119.90",
          shipping: "€4.90 shipping · free from €150.00",
          delivery: "2–4 days",
          stock: "2 of 3 variants in stock",
          attributes: { waterproof: true },
        },
        {
          product: 2,
          name: "Product 2",
          from: "€12.00",
          shipping: "€4.90 shipping · free from €150.00",
          delivery: "1 day",
          stock: "1 of 1 variant in stock, few left",
          attributes: { fit: "slim" },
        },
      ],
      cheapest: 2,
      fastest: 2,
    },
  });
});

test("an error and a product that is out of stock pass through the model view", () => {
  expect(modelCompareOutput({ error: "No product 9." })).toEqual({
    type: "json",
    value: { error: "No product 9." },
  });
  const { value } = modelCompareOutput({
    products: [view(1, [at(100, "NO")]), view(2, [at(200, "ALOT")])],
  });
  expect(JSON.stringify(value)).toContain('"stock":"out of stock"');
  expect(value).toMatchObject({ shared: { color: "black" }, cheapest: 2 });
});

test("four seed-like products with seven variants need about 1,050 characters for the model", () => {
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

  expect(compact).toBeLessThan(1_200);
  expect(compact).toBeLessThan(full * 0.1);
});

test("the tool takes two to four whole product numbers", async () => {
  const { compareProducts } = createShopTools({} as never);
  const schema = asSchema(compareProducts.inputSchema);
  const accepts = async (products: unknown) =>
    (await schema.validate?.({ products }))?.success;

  expect(await accepts([2, 3])).toBe(true);
  expect(await accepts([1, 2, 3, 4])).toBe(true);
  expect(await accepts([1])).toBe(false);
  expect(await accepts([1, 2, 3, 4, 5])).toBe(false);
  expect(await accepts([1, 2.5])).toBe(false);
  expect(await accepts([0, 2])).toBe(false);
  expect(await accepts(["2", "3"])).toBe(false);
  expect(await accepts(undefined)).toBe(false);
});
