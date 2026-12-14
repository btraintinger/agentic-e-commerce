import { TRPCClientError } from "@trpc/client";
import { beforeEach, expect, test, vi } from "vitest";
import { createShop, type SearchInput, type Shop } from "@/agent/shop";
import type { CatalogProduct } from "@/catalog/types";
import { embeddingProfile } from "@/catalog/embedding-profile";
import { fakeCatalog } from "../../support/fake-catalog";
import {
  categories,
  fakeCart,
  jacket,
  mug,
  offer,
  soldOut,
} from "../../support/shop-fixtures";

vi.mock("server-only", () => ({}));

const { embedCatalogText } = vi.hoisted(() => ({ embedCatalogText: vi.fn() }));
vi.mock("@/catalog/embed-text", () => ({ embedCatalogText }));

const embedding = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));

beforeEach(() => {
  embedCatalogText.mockReset().mockResolvedValue(embedding);
});

/** A search that must not fail. */
async function search(shop: Shop, input: SearchInput) {
  const result = await shop.searchProducts(input);
  if ("error" in result) throw new Error(result.error);
  return result;
}

function setup(products: CatalogProduct[] = [jacket, mug]) {
  const catalog = fakeCatalog(products);
  const cart = fakeCart();
  const shop = createShop(catalog.trpc, catalog.queryClient, cart);
  return { shop, cart, ...catalog };
}

/** A shop that already found the jacket as 1 and the mug as 2. */
async function found() {
  const context = setup();
  await context.shop.searchProducts({ query: "jacket" });
  return context;
}

test("a search sends the query vector and the price range in cents without fetching vendors", async () => {
  const { shop, searches, vendorCalls } = setup();

  await search(shop, {
    query: "rain jacket",
    minPriceEur: 10,
    maxPriceEur: 129.9,
  });

  expect(embedCatalogText).toHaveBeenCalledWith("query", "rain jacket");
  expect(searches()[0]).toMatchObject({
    q: "rain jacket",
    minPrice: 1000,
    maxPrice: 12990,
    limit: 5,
    semantic: { profile: embeddingProfile.id, embedding },
  });
  expect(vendorCalls()).toBe(0);
});

test("a search falls back to the text search without the embedding model", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  embedCatalogText.mockRejectedValue(new Error("no model"));
  const { shop, searches } = setup();

  const { products } = await search(shop, { query: "mug" });

  expect(searches()[0]).not.toHaveProperty("semantic");
  expect(products).toHaveLength(2);
});

test("a search returns numbered products with all variants and offers including out-of-stock", async () => {
  const { shop } = setup();

  const { products } = await search(shop, { query: "jacket" });

  expect(products.map(({ product, name }) => [product, name])).toEqual([
    [1, "Rain Jacket"],
    [2, "Mug"],
  ]);
  expect(products[0]?.variants.map(({ name }) => name)).toEqual([
    "Navy / M",
    "Navy / L",
    "Red / M",
  ]);
  expect(products[1]?.variants[0]?.offers).toEqual([
    expect.objectContaining({
      id: "o-mug",
      vendor: "Nordic Gear",
      price: 1200,
    }),
  ]);
});

test("a search keeps products with an offer inside the price range including out-of-stock, at most 5", async () => {
  const many = Array.from({ length: 8 }, (_, index) => ({
    ...mug,
    id: `mug-${index}`,
    name: `Mug ${index}`,
  }));
  const { shop } = setup([soldOut, ...many]);

  const { products } = await search(shop, {
    query: "mug",
    maxPriceEur: 50,
  });

  expect(products.map(({ name }) => name)).toEqual([
    "Gone",
    "Mug 0",
    "Mug 1",
    "Mug 2",
    "Mug 3",
  ]);
});

test("a price range is met by any offer inside it, including out-of-stock ones", async () => {
  const { shop } = setup();

  const { products } = await search(shop, {
    query: "x",
    minPriceEur: 100,
    maxPriceEur: 125,
  });
  expect(products.map(({ name }) => name)).toEqual(["Rain Jacket"]);

  const outOfStockOnly = await search(shop, {
    query: "x",
    minPriceEur: 90,
    maxPriceEur: 105,
  });
  expect(outOfStockOnly.products.map(({ name }) => name)).toEqual([
    "Rain Jacket",
  ]);
  expect(outOfStockOnly.products[0]?.variants[0]?.offers).toEqual([
    expect.objectContaining({ id: "o-navy-m-gone", stock: "NO" }),
  ]);
});

test("out-of-stock products appear in search results, while addToCart refuses them and empty searches say so", async () => {
  const { shop, cart } = setup([soldOut]);

  const foundSoldOut = await search(shop, { query: "gone" });
  expect(foundSoldOut.products).toHaveLength(1);
  expect(foundSoldOut.products[0]?.variants[0]?.offers[0]).toMatchObject({
    id: "o-gone",
    stock: "NO",
  });
  expect(await shop.addToCart({ product: 1 })).toEqual({
    error: "Gone is sold out.",
  });
  expect(cart.items()).toEqual([]);

  const empty = setup([]);
  expect(await search(empty.shop, { query: "gone" })).toEqual({
    products: [],
    message: 'No product found for "gone".',
  });
});

test("numbers keep counting over searches and a product found again keeps its number", async () => {
  const { shop, answer } = setup([jacket, mug]);
  await search(shop, { query: "jacket" });

  const other = { ...mug, id: "p-other", name: "Other" };
  answer([other, jacket]);
  const { products } = await search(shop, { query: "other" });

  expect(products.map(({ product, name }) => [product, name])).toEqual([
    [3, "Other"],
    [1, "Rain Jacket"],
  ]);
});

test("addToCart adds a variant named in any way and returns action plus quote", async () => {
  const { shop } = await found();

  const cart = await shop.addToCart({
    product: 1,
    variant: "m NAVY",
    vendor: "Nordic",
    quantity: 2,
  });

  expect(cart).toEqual({
    action: "Added 2 × Rain Jacket (Navy / M, Nordic Gear).",
    valid: true,
    shipments: [
      {
        vendor: "Nordic Gear",
        items: [
          {
            product: 1,
            name: "Rain Jacket",
            variant: "Navy / M",
            price: 11990,
            quantity: 2,
            total: 23980,
          },
        ],
        subtotal: 23980,
        shippingCost: 0,
        deliveryDays: { min: 2, max: 4 },
      },
    ],
    totals: {
      items: 23980,
      shippingAndPackageTax: 0,
      grand: 23980,
    },
    deliveryDays: { min: 2, max: 4 },
    packageCount: 1,
    issues: [],
  });
});

test("addToCart finds a variant by one attribute value", async () => {
  const { shop, cart } = await found();

  await shop.addToCart({
    product: 1,
    variant: "red",
    vendor: "outdoor",
    quantity: 1,
  });

  expect(cart.items()).toEqual([{ offerId: "o-red-m-acme", quantity: 1 }]);
});

test("addToCart defaults quantity to 1 and takes the only variant and cheapest offer", async () => {
  const { shop, cart } = await found();

  await shop.addToCart({ product: 2 });

  expect(cart.items()).toEqual([{ offerId: "o-mug", quantity: 1 }]);
});

test("addToCart picks the cheapest offer in stock of the variant", async () => {
  const { shop, cart } = await found();

  await shop.addToCart({ product: 1, variant: "Navy / M", quantity: 1 });

  expect(cart.items()).toEqual([{ offerId: "o-navy-m-nord", quantity: 1 }]);
});

test("addToCart adds onto the existing quantity of the same offer", async () => {
  const { shop, cart } = await found();

  await shop.addToCart({ product: 2, quantity: 2 });
  const result = await shop.addToCart({ product: 2, quantity: 3 });

  expect(cart.items()).toEqual([{ offerId: "o-mug", quantity: 5 }]);
  expect(result).toMatchObject({ totals: { items: 6000 } });
});

test("addToCart refuses a quantity above stock instead of lowering it", async () => {
  const { shop, cart } = await found();

  // Navy / M at Nordic Gear has few left: at most 10.
  const result = await shop.addToCart({
    product: 1,
    variant: "Navy / M",
    vendor: "Nordic",
    quantity: 11,
  });

  expect(result).toEqual({
    error: "Only 10 of Rain Jacket (Navy / M) available.",
  });
  expect(cart.items()).toEqual([]);
});

test("addToCart counts what the cart already holds against the stock cap", async () => {
  const { shop, cart } = await found();
  const input = { product: 1, variant: "Navy / M", vendor: "Nordic" };
  await shop.addToCart({ ...input, quantity: 9 });

  const over = await shop.addToCart({ ...input, quantity: 2 });
  const at = await shop.addToCart({ ...input, quantity: 1 });

  expect(over).toEqual({
    error: "Only 10 of Rain Jacket (Navy / M) available.",
  });
  expect(at).not.toHaveProperty("error");
  expect(cart.items()).toEqual([{ offerId: "o-navy-m-nord", quantity: 10 }]);
});

test("addToCart cannot add an offer without stock", async () => {
  const { shop, cart } = await found();

  const result = await shop.addToCart({
    product: 1,
    variant: "Navy / L",
    quantity: 1,
  });

  expect(result).toEqual({ error: "Rain Jacket (Navy / L) is sold out." });
  expect(cart.items()).toEqual([]);
});

test("addToCart reuses the single cart line of a product when variant or vendor is omitted", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({
    product: 1,
    variant: "red",
    vendor: "Acme",
    quantity: 1,
  });

  await shop.addToCart({ product: 1, quantity: 3 });

  expect(cart.items()).toEqual([{ offerId: "o-red-m-short", quantity: 4 }]);
});

test("addToCart ignores sold-out held offers when variant or vendor is omitted", async () => {
  const { shop, cart } = await found();
  // o-navy-m-gone is sold out on Navy / M; Nordic Gear and Acme Outdoor are in stock.
  cart.add("o-navy-m-gone", 1);

  const byVariant = await shop.addToCart({
    product: 1,
    variant: "Navy / M",
    quantity: 1,
  });
  expect(byVariant).not.toHaveProperty("error");
  expect(cart.items()).toEqual([
    { offerId: "o-navy-m-gone", quantity: 1 },
    { offerId: "o-navy-m-nord", quantity: 1 },
  ]);

  // Omitting variant with only a sold-out held offer does not reuse the sold-out line.
  cart.clear();
  cart.add("o-navy-l-acme", 1);
  const noVariant = await shop.addToCart({ product: 1, quantity: 1 });
  expect(noVariant).toEqual({
    error: 'Which variant of Rain Jacket? Variants: "Navy / M", "Red / M".',
  });
});

test("a second variant of a product in the cart is a second line", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({ product: 1, variant: "Navy / M", quantity: 1 });

  await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "outdoor",
    quantity: 2,
  });

  expect(cart.items()).toEqual([
    { offerId: "o-navy-m-nord", quantity: 1 },
    { offerId: "o-red-m-acme", quantity: 2 },
  ]);
});

test("removeFromCart without quantity removes the whole line", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({ product: 2, quantity: 3 });
  await shop.addToCart({ product: 1, variant: "red", quantity: 1 });

  const result = await shop.removeFromCart({ product: 2 });

  expect(cart.items()).toEqual([{ offerId: "o-red-m-acme", quantity: 1 }]);
  expect(result).toMatchObject({
    action: "Removed Mug (White, Nordic Gear).",
    shipments: [{ items: [{ product: 1 }] }],
  });
});

test("removeFromCart with quantity subtracts and removes when reaching zero", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({ product: 2, quantity: 3 });

  const reduced = await shop.removeFromCart({ product: 2, quantity: 1 });
  expect(cart.items()).toEqual([{ offerId: "o-mug", quantity: 2 }]);
  expect(reduced).toMatchObject({
    action: "Reduced Mug (White, Nordic Gear) to 2.",
    totals: { items: 2400 },
  });

  const emptied = await shop.removeFromCart({ product: 2, quantity: 5 });
  expect(cart.items()).toEqual([]);
  expect(emptied).toMatchObject({
    action: "Removed Mug (White, Nordic Gear).",
    shipments: [],
  });
});

test("removeFromCart without variant, vendor, or quantity removes all lines of that product", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({ product: 1, variant: "Navy / M", quantity: 1 });
  await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "outdoor",
    quantity: 2,
  });
  await shop.addToCart({ product: 2, quantity: 1 });

  const result = await shop.removeFromCart({ product: 1 });

  expect(result).toMatchObject({
    action: "Removed all 2 lines of Rain Jacket.",
    shipments: [{ items: [{ product: 2, quantity: 1 }] }],
  });
  expect(cart.items()).toEqual([{ offerId: "o-mug", quantity: 1 }]);
});

test("removeFromCart with quantity on a multi-line product asks for clarification", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({ product: 1, variant: "Navy / M", quantity: 2 });
  await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "outdoor",
    quantity: 2,
  });

  const result = await shop.removeFromCart({ product: 1, quantity: 1 });

  expect(result).toEqual({
    error:
      'Several cart lines of Rain Jacket fit. Name the variant and the vendor: "Navy / M" from Nordic Gear; "Red / M" from Acme Outdoor.',
  });
  expect(cart.items()).toHaveLength(2);
});

test("removeFromCart with ambiguous variant asks for clarification", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "Acme Outdoor",
    quantity: 1,
  });
  await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "Acme",
    quantity: 2,
  });

  const ambiguous = await shop.removeFromCart({
    product: 1,
    variant: "Red / M",
  });
  expect(ambiguous).toEqual({
    error:
      'Several cart lines of Rain Jacket fit. Name the variant and the vendor: "Red / M" from Acme Outdoor; "Red / M" from Acme.',
  });

  await shop.removeFromCart({
    product: 1,
    variant: "Red / M",
    vendor: "Acme",
  });
  expect(cart.items()).toEqual([{ offerId: "o-red-m-acme", quantity: 1 }]);
});

test("clearCart empties the cart with zero network calls", async () => {
  const { shop, cart, validate } = await found();
  await shop.addToCart({ product: 2, quantity: 2 });
  validate.mockClear();

  const cleared = shop.clearCart();
  expect(cleared).toMatchObject({
    action: "Cleared the cart.",
    shipments: [],
    totals: { items: 0, grand: 0 },
  });
  expect(cart.items()).toEqual([]);
  expect(validate).not.toHaveBeenCalled();

  const again = shop.clearCart();
  expect(again).toMatchObject({
    action: "The cart is already empty.",
    shipments: [],
  });
  expect(validate).not.toHaveBeenCalled();
});

test("addOffer resolves the offer locally by id with zero vendors.list and zero cart.validate calls", async () => {
  const { shop, cart, validate, vendorCalls } = await found();
  validate.mockClear();

  const first = shop.addOffer("o-navy-m-nord");
  const second = shop.addOffer("O-NAVY-M-NORD");

  expect(first).toEqual({ ok: true });
  expect(second).toEqual({ ok: true });
  expect(cart.items()).toEqual([{ offerId: "o-navy-m-nord", quantity: 2 }]);
  expect(validate).not.toHaveBeenCalled();
  expect(vendorCalls()).toBe(0);

  // Respects stock cap (LITTLE = 10).
  cart.setQuantity("o-navy-m-nord", 10);
  const capped = shop.addOffer("o-navy-m-nord");
  expect(capped).toEqual({
    error: "Only 10 of Rain Jacket (Navy / M) available.",
  });
  expect(cart.items()).toEqual([{ offerId: "o-navy-m-nord", quantity: 10 }]);

  // Refuses sold-out offers and unknown offers.
  expect(shop.addOffer("o-navy-l-acme")).toEqual({
    error: "Rain Jacket (Navy / L) is sold out.",
  });
  expect(shop.addOffer("o-missing")).toEqual({
    error: "Offer not found in current search results.",
  });
  expect(validate).not.toHaveBeenCalled();
  expect(vendorCalls()).toBe(0);
});

test("unknown product errors explain what to do whether the cart is empty or not", async () => {
  const empty = setup();
  expect(await empty.shop.addToCart({ product: 3, quantity: 1 })).toEqual({
    error: "No product 3. No product was found yet; search first.",
  });

  // Persisted cart items exist before any search or viewCart.
  empty.cart.add("o-mug", 1);
  expect(await empty.shop.removeFromCart({ product: 1 })).toEqual({
    error:
      "No product 1. Use viewCart to see items in the cart or searchProducts to find products.",
  });

  const { shop, cart } = await found();
  expect(await shop.addToCart({ product: 12, quantity: 1 })).toEqual({
    error: "No product 12. Known: 1–2.",
  });
  expect(cart.items()).toEqual([]);

  const one = setup([mug]);
  await one.shop.searchProducts({ query: "mug" });
  expect(await one.shop.addToCart({ product: 2, quantity: 1 })).toEqual({
    error: "No product 2. Known: 1.",
  });
});

test.each([
  [
    { product: 1, quantity: 1 },
    'Which variant of Rain Jacket? Variants: "Navy / M", "Red / M".',
  ],
  [
    { product: 1, variant: "M", quantity: 1 },
    '"M" fits several variants of Rain Jacket: "Navy / M", "Red / M".',
  ],
  [
    { product: 1, variant: "green", quantity: 1 },
    'Rain Jacket has no variant "green". Variants: "Navy / M", "Red / M".',
  ],
  [
    { product: 1, variant: "Navy / L", quantity: 1 },
    "Rain Jacket (Navy / L) is sold out.",
  ],
  [
    { product: 1, variant: "Navy / M", vendor: "Zalando", quantity: 1 },
    'Navy / M is not sold by "Zalando". Vendors: "Acme Outdoor", "Nordic Gear", "Acme".',
  ],
  [
    { product: 1, variant: "Navy / M", vendor: "acme", quantity: 1 },
    'Navy / M is sold out at "Acme".',
  ],
])(
  "addToCart %j is an error output the model can read: %s",
  async (input, error) => {
    const { shop, cart } = await found();

    expect(await shop.addToCart(input)).toEqual({ error });
    expect(cart.items()).toEqual([]);
  },
);

test("removeFromCart on an absent line returns a readable error", async () => {
  const { shop } = await found();

  expect(
    await shop.removeFromCart({
      product: 1,
      variant: "Red / M",
      vendor: "Acme",
    }),
  ).toEqual({
    error: "Product 1 (Rain Jacket) has no such line in the cart.",
  });
});

test("viewCart shows the final prices of the whole cart", async () => {
  const { shop, validate } = await found();
  expect(await shop.viewCart()).toMatchObject({
    valid: true,
    shipments: [],
    totals: { items: 0, grand: 0 },
    packageCount: 0,
  });
  expect(validate).not.toHaveBeenCalled();

  await shop.addToCart({ product: 2, quantity: 2 });

  expect(await shop.viewCart()).toEqual({
    valid: true,
    shipments: [
      {
        vendor: "Nordic Gear",
        items: [
          {
            product: 2,
            name: "Mug",
            variant: "White",
            price: 1200,
            quantity: 2,
            total: 2400,
          },
        ],
        subtotal: 2400,
        shippingCost: 980,
        freeShippingMissing: 12600,
        deliveryDays: { min: 2, max: 4 },
      },
    ],
    totals: {
      items: 2400,
      shippingAndPackageTax: 980,
      grand: 3380,
    },
    deliveryDays: { min: 2, max: 4 },
    packageCount: 1,
    issues: [],
  });
  expect(validate).toHaveBeenLastCalledWith(
    { items: [{ offerId: "o-mug", quantity: 2 }] },
    expect.anything(),
  );
});

test("viewCart names known products in issues using server metadata without leaking offer ids", async () => {
  const { shop, cart } = setup([jacket, mug, soldOut]);
  cart.add("o-gone", 1);
  cart.add("o-unknown", 1);

  const result = await shop.viewCart();
  expect(result).toMatchObject({
    valid: false,
    issues: [
      "Offer o-unknown not found",
      "Insufficient stock for offer #1 Gone (One): requested 1, available NO",
    ],
  });
  // And the sold-out item can be removed directly in a fresh chat without any search!
  await shop.removeFromCart({ product: 1 });
  expect(cart.items()).toEqual([{ offerId: "o-unknown", quantity: 1 }]);
});

test("viewCart and searchProducts return failed tRPC requests as error outputs", async () => {
  const { shop, validate, queryClient } = await found();
  await shop.addToCart({ product: 2, quantity: 1 });
  const down = TRPCClientError.from({
    error: {
      message: "Database is down",
      code: -32603,
      data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
    },
  });
  validate.mockRejectedValue(down);

  expect(await shop.viewCart()).toEqual({
    error: "The cart could not be calculated: Database is down",
  });

  vi.spyOn(queryClient, "fetchQuery").mockRejectedValueOnce(down);
  expect(await shop.searchProducts({ query: "jacket" })).toEqual({
    error: "The search failed: Database is down",
  });
});

test("cartSummary reports an empty cart, reuses fresh quotes, refetches stale ones, and numbers persisted items", async () => {
  const { shop, cart, validate, queryClient } = setup([jacket, mug]);
  expect(await shop.cartSummary()).toBe("Current cart: empty.");
  expect(validate).not.toHaveBeenCalled();

  // Persisted cart in a fresh chat (no prior search): cartSummary quotes and assigns #1.
  cart.add("o-mug", 2);
  const summary = await shop.cartSummary();
  expect(summary).toBe("Current cart:\n- #1 Mug (White, Nordic Gear) ×2");
  expect(shop.numberOf("p-mug")).toBe(1);
  expect(validate).toHaveBeenCalledTimes(1);

  // Calling cartSummary again while fresh uses the cached quote.
  const cached = await shop.cartSummary();
  expect(cached).toBe(summary);
  expect(validate).toHaveBeenCalledTimes(1);

  // Invalidating the cached quote makes cartSummary refetch.
  await queryClient.invalidateQueries({ queryKey: ["cart", "quote"] });
  await shop.cartSummary();
  expect(validate).toHaveBeenCalledTimes(2);

  // And product #1 can be removed right away.
  await shop.removeFromCart({ product: 1, quantity: 1 });
  expect(cart.items()).toEqual([{ offerId: "o-mug", quantity: 1 }]);
});

test("reset forgets the numbers and keeps the cart", async () => {
  const { shop, cart } = await found();
  await shop.addToCart({ product: 2, quantity: 1 });

  shop.reset();

  expect(await shop.addToCart({ product: 2, quantity: 1 })).toEqual({
    error:
      "No product 2. Use viewCart to see items in the cart or searchProducts to find products.",
  });
  expect(cart.items()).toHaveLength(1);
  // A product in the cart gets a number again, and its line can be changed.
  expect(await shop.viewCart()).toMatchObject({
    shipments: [{ items: [{ product: 1 }] }],
  });
  await shop.addToCart({ product: 1, quantity: 3 });
  expect(cart.items()[0]?.quantity).toBe(4);
  const { products } = await search(shop, { query: "jacket" });
  expect(products.map(({ product }) => product)).toEqual([2, 1]);
});

const lightBlue: CatalogProduct = {
  ...mug,
  id: "p-shirt",
  name: "Shirt",
  variants: [
    {
      ...mug.variants[0],
      id: "v-light",
      name: "Light Blue",
      attributes: { color: "light blue", ram: 8 },
      offers: [offer("o-light", "v-nord", 2000)],
    },
    {
      ...mug.variants[0],
      id: "v-blue",
      name: "Blue",
      attributes: { color: "blue", ram: 16 },
      offers: [
        offer("o-blue-acme", "v-acme", 2500),
        offer("o-blue-nord", "v-nord", 2100),
      ],
    },
  ],
};

test("a variant named Blue does not change the line of Light Blue", async () => {
  const { shop, cart } = setup([lightBlue]);
  await search(shop, { query: "shirt" });
  await shop.addToCart({ product: 1, variant: "Light Blue", quantity: 2 });

  await shop.addToCart({ product: 1, variant: "Blue", quantity: 1 });

  expect(cart.items()).toEqual([
    { offerId: "o-light", quantity: 2 },
    { offerId: "o-blue-nord", quantity: 1 },
  ]);
});

test("a variant named by an attribute value finds the cart line, whatever vendor is cheapest", async () => {
  const { shop, cart } = setup([lightBlue]);
  await search(shop, { query: "shirt" });
  await shop.addToCart({
    product: 1,
    variant: "Blue",
    vendor: "Acme",
    quantity: 1,
  });

  await shop.addToCart({ product: 1, variant: "16", quantity: 2 });

  expect(cart.items()).toEqual([{ offerId: "o-blue-acme", quantity: 3 }]);
});

test("a line of a variant that is sold out now can still be removed", async () => {
  const { shop, cart, answer } = setup([lightBlue]);
  await search(shop, { query: "shirt" });
  await shop.addToCart({ product: 1, variant: "Light Blue", quantity: 1 });
  const gone = structuredClone(lightBlue);
  gone.variants[0].offers[0].stock = "NO";
  answer([gone]);
  await search(shop, { query: "shirt" });

  await shop.removeFromCart({ product: 1, variant: "Light Blue" });

  expect(cart.items()).toEqual([]);
});

test("without product data the exact variant words win over a subset", async () => {
  const { shop, cart } = setup([lightBlue]);
  await search(shop, { query: "shirt" });
  await shop.addToCart({ product: 1, variant: "Light Blue", quantity: 2 });
  await shop.addToCart({
    product: 1,
    variant: "Blue",
    vendor: "Nordic",
    quantity: 1,
  });
  shop.reset();
  await shop.viewCart();

  await shop.removeFromCart({ product: 1, variant: "blue" });

  expect(cart.items()).toEqual([{ offerId: "o-light", quantity: 2 }]);
});

test("without product data a subset of the words still finds a single line", async () => {
  const { shop, cart } = setup([jacket]);
  await search(shop, { query: "jacket" });
  await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "outdoor",
    quantity: 2,
  });
  shop.reset();
  await shop.viewCart();

  await shop.removeFromCart({ product: 1, variant: "red", quantity: 1 });

  expect(cart.items()).toEqual([{ offerId: "o-red-m-acme", quantity: 1 }]);
});

test("a search with the lowest price above the highest is an error output", async () => {
  const { shop, searches } = setup();

  expect(
    await shop.searchProducts({ query: "x", minPriceEur: 50, maxPriceEur: 10 }),
  ).toEqual({
    error: "The lowest price 50 is higher than the highest price 10.",
  });
  expect(await shop.searchProducts({ query: "x", minPriceEur: 1e300 })).toEqual(
    { error: "The price limits are not valid amounts." },
  );
  expect(searches()).toEqual([]);
});

test("a search with a price range shows only offers inside it and takes the one inside it by default", async () => {
  const { shop, cart } = setup([jacket]);

  const { products } = await search(shop, {
    query: "jacket",
    maxPriceEur: 125,
  });

  expect(
    products[0]?.variants.map(({ name, offers }) => [
      name,
      offers.map(({ vendor }) => vendor),
    ]),
  ).toEqual([["Navy / M", ["Acme", "Nordic Gear"]]]);
  await shop.addToCart({ product: 1, variant: "Navy / M", quantity: 1 });
  expect(cart.items()).toEqual([{ offerId: "o-navy-m-nord", quantity: 1 }]);
});

test("a card of an earlier search can still add an offer outside the later price range", async () => {
  const { shop, cart } = setup([jacket]);
  await search(shop, { query: "jacket" });
  // The same product again, now under €125: it is still number 1.
  const { products } = await search(shop, {
    query: "jacket",
    maxPriceEur: 125,
  });
  expect(products[0]?.product).toBe(1);

  const result = await shop.addToCart({
    product: 1,
    variant: "Red / M",
    vendor: "Acme Outdoor",
    quantity: 1,
  });

  expect(result).toMatchObject({
    shipments: [{ vendor: "Acme Outdoor", items: [{ variant: "Red / M" }] }],
  });
  await shop.addToCart({
    product: 1,
    variant: "Navy / M",
    vendor: "Acme Outdoor",
    quantity: 1,
  });
  expect(cart.items().map(({ offerId }) => offerId)).toEqual([
    "o-red-m-acme",
    "o-navy-m-acme",
  ]);
});

test("a variant outside the price range can be added anyway, with its cheapest offer", async () => {
  const { shop, cart } = setup([jacket]);
  await search(shop, { query: "jacket", maxPriceEur: 125 });

  await shop.addToCart({ product: 1, variant: "red", quantity: 1 });

  expect(cart.items()).toEqual([{ offerId: "o-red-m-acme", quantity: 1 }]);
});

test("a later search without a range sells all offers again", async () => {
  const { shop } = setup([jacket]);
  await search(shop, { query: "jacket", maxPriceEur: 125 });
  await search(shop, { query: "jacket" });

  expect(
    await shop.addToCart({
      product: 1,
      variant: "red",
      vendor: "outdoor",
      quantity: 1,
    }),
  ).toMatchObject({
    shipments: [{ items: [{ variant: "Red / M" }] }],
  });
});

test("numberOf looks up without assigning", async () => {
  const { shop } = await found();

  expect(shop.numberOf("p-mug")).toBe(2);
  expect(shop.numberOf("p-unknown")).toBeUndefined();
});

test("listCategories returns categories sorted alphabetically by name without ids", async () => {
  const { shop, categoryCalls } = setup();

  const result = await shop.listCategories();

  expect(categoryCalls()).toBe(1);
  expect(result).toEqual({
    categories: [
      {
        name: "Books",
        description: "Textbooks and technical guides",
      },
      {
        name: "Kitchen",
        description: "Mugs, bottles, and everyday tableware",
      },
      {
        name: "Outdoor",
        description: "Weatherproof gear and clothing for outside",
      },
    ],
  });
  for (const { id } of categories)
    expect(JSON.stringify(result)).not.toContain(id);
});

test("listCategories handles an empty category list", async () => {
  const { shop, answerCategories } = setup();
  answerCategories([]);

  expect(await shop.listCategories()).toEqual({ categories: [] });
});

test("listCategories caches forever with staleTime Infinity", async () => {
  const { shop, queryClient } = setup();
  const fetchSpy = vi.spyOn(queryClient, "fetchQuery");

  await shop.listCategories();

  expect(fetchSpy).toHaveBeenCalledWith(
    expect.objectContaining({ staleTime: Number.POSITIVE_INFINITY }),
  );
});

test("listCategories returns TRPCClientError as error output and rethrows other errors", async () => {
  const { shop, queryClient } = setup();
  const down = TRPCClientError.from({
    error: {
      message: "Database is down",
      code: -32603,
      data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
    },
  });

  vi.spyOn(queryClient, "fetchQuery").mockRejectedValueOnce(down);
  expect(await shop.listCategories()).toEqual({
    error: "The categories could not be loaded: Database is down",
  });

  const boom = new Error("Unexpected failure");
  vi.spyOn(queryClient, "fetchQuery").mockRejectedValueOnce(boom);
  await expect(shop.listCategories()).rejects.toThrow("Unexpected failure");
});

test("compareProducts returns the numbered products with all variants and offers", async () => {
  const { shop } = await found();

  const result = shop.compareProducts({ products: [2, 1] });

  if ("error" in result) throw new Error(result.error);
  expect(result.products.map(({ product, name }) => [product, name])).toEqual([
    [2, "Mug"],
    [1, "Rain Jacket"],
  ]);
  expect(result.products[1]?.variants).toHaveLength(3);
  expect(result.products[1]?.variants[0]?.offers).toHaveLength(3);
});

test("compareProducts shows what the cards showed: only the offers inside the price range of the search", async () => {
  const { shop } = setup();
  const shown = await search(shop, { query: "jacket", maxPriceEur: 125 });

  const result = shop.compareProducts({ products: [1, 2] });

  if ("error" in result) throw new Error(result.error);
  expect(result.products).toEqual(shown.products);
  expect(result.products[0]?.variants.map(({ name }) => name)).toEqual([
    "Navy / M",
  ]);
  expect(result.products[0]?.variants[0]?.offers.map(({ id }) => id)).toEqual([
    "o-navy-m-gone",
    "o-navy-m-nord",
  ]);
});

test("compareProducts says which numbers it does not know and which it got twice", async () => {
  const { shop } = await found();

  expect(shop.compareProducts({ products: [1, 9] })).toEqual({
    error: "No product 9. Known: 1–2.",
  });
  expect(shop.compareProducts({ products: [1, 2, 1] })).toEqual({
    error: "Product 1 named more than once. Name each product once.",
  });
  expect(shop.compareProducts({ products: [1, 2, 2, 1] })).toEqual({
    error: "Products 2, 1 named more than once. Name each product once.",
  });
});

test("compareProducts needs two to four products", async () => {
  const { shop } = await found();

  expect(shop.compareProducts({ products: [1] })).toEqual({
    error: "Compare 2 to 4 products, not 1. Name them by their numbers.",
  });
  expect(shop.compareProducts({ products: [1, 2, 3, 4, 5] })).toEqual({
    error: "Compare 2 to 4 products, not 5. Name them by their numbers.",
  });
});

test("compareProducts asks for a search when a product is only known from the cart", async () => {
  const { shop, cart } = setup([jacket, mug]);
  cart.add("o-mug", 1);
  cart.add("o-navy-m-nord", 1);
  await shop.cartSummary();

  expect(shop.compareProducts({ products: [1, 2] })).toEqual({
    error:
      "Product 1 has no details in this chat. Use searchProducts to find it again, then compare.",
  });
});
