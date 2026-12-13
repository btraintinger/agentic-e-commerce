import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { embeddingProfile } from "@/catalog/embedding-profile";
import { getDb } from "@/server/db";
import { productEmbeddings } from "@/server/db/schema";
import { client } from "../support/trpc-client";

vi.mock("server-only", () => ({}));

describe.skipIf(!process.env.TEST_DATABASE_URL)("PostgreSQL products", () => {
  const api = client();

  it("lists products with variants and offers and looks up an uppercase product ID", async () => {
    const [products, vendors] = await Promise.all([
      api.products.list.query(),
      api.vendors.list.query(),
    ]);
    const vendorNames = new Map(vendors.map(({ id, name }) => [id, name]));

    expect(products).toHaveLength(201);
    const [product] = products;
    const [variant] = product.variants;
    const [offer] = variant.offers;
    expect(z.uuid().safeParse(product.id).success).toBe(true);
    expect(z.uuid().safeParse(variant.id).success).toBe(true);
    expect(z.uuid().safeParse(offer.id).success).toBe(true);
    expect(variant).not.toHaveProperty("productId");
    expect(offer.currency).toBe("EUR");
    expect(offer.vendorName).toBe(vendorNames.get(offer.vendorId));
    expect(offer.deliveryDays.min).toBeTypeOf("number");
    expect(offer.deliveryDays.max).toBeTypeOf("number");
    expect(offer).not.toHaveProperty("vendor");
    expect(offer).not.toHaveProperty("variantId");
    expect(offer).not.toHaveProperty("deliveryDaysMin");
    expect(offer).not.toHaveProperty("deliveryDaysMax");
    for (const item of products) {
      for (const itemVariant of item.variants) {
        const expected = [...itemVariant.offers].sort(
          (a, b) => a.price - b.price || a.id.localeCompare(b.id),
        );
        expect(itemVariant.offers).toEqual(expected);
        for (const itemOffer of itemVariant.offers) {
          expect(itemOffer.vendorName).toBe(
            vendorNames.get(itemOffer.vendorId),
          );
          expect(itemOffer).not.toHaveProperty("vendor");
        }
      }
    }
    await expect(
      api.products.byId.query({ id: product.id.toUpperCase() }),
    ).resolves.toEqual(product);
  });

  it("matches mixed-case substrings in product names, descriptions, brands, and tags", async () => {
    const all = await api.products.list.query();
    for (const q of [
      "hEaDpHoNe",
      "jku LeArNiNg CeNtEr",
      "FJÄLLRÄVEN",
      "STARTER-SET",
    ]) {
      const expected = all.filter((product) =>
        [
          product.name,
          product.description,
          product.brand ?? "",
          ...product.tags,
        ].some((value) => value.toLowerCase().includes(q.toLowerCase())),
      );
      expect(expected.length).toBeGreaterThan(0);
      await expect(api.products.list.query({ q })).resolves.toEqual(expected);
    }
  });

  it("treats SQL pattern characters as literal search text", async () => {
    const all = await api.products.list.query();
    for (const q of ["%", "_", "\\"]) {
      const expected = all.filter((product) =>
        [
          product.name,
          product.description,
          product.brand ?? "",
          ...product.tags,
        ].some((value) => value.includes(q)),
      );
      expect(expected.length).toBeLessThan(all.length);
      await expect(api.products.list.query({ q })).resolves.toEqual(expected);
    }
  });

  it("combines category, search and price filters and accepts one-sided bounds", async () => {
    const all = await api.products.list.query();
    const [category] = await api.categories.list.query();
    const minPrice = 1000;
    const maxPrice = 5000;
    const expected = all.filter((product) =>
      product.variants.some((variant) =>
        variant.offers.some(
          (offer) => offer.price >= minPrice && offer.price <= maxPrice,
        ),
      ),
    );
    expect(expected.length).toBeGreaterThan(0);
    await expect(
      api.products.list.query({ minPrice, maxPrice }),
    ).resolves.toEqual(expected);
    await expect(
      api.products.list.query({ maxPrice: Number.MAX_SAFE_INTEGER }),
    ).resolves.toEqual(all);
    await expect(
      api.products.list.query({ minPrice: Number.MAX_SAFE_INTEGER }),
    ).resolves.toEqual([]);
    await expect(
      api.products.list.query({
        category: category.id,
        q: "student",
        minPrice,
        maxPrice,
      }),
    ).resolves.toEqual(
      expected.filter(
        (product) =>
          product.categoryId === category.id &&
          [
            product.name,
            product.description,
            product.brand ?? "",
            ...product.tags,
          ].some((value) => value.toLowerCase().includes("student")),
      ),
    );
  });

  it("includes exact price bounds and requires the same offer to satisfy both", async () => {
    const q = "ThinkPad X1 Carbon Student Edition";
    const [product] = await api.products.list.query({ q });
    const prices = [
      ...new Set(
        product.variants.flatMap(({ offers }) =>
          offers.map(({ price }) => price),
        ),
      ),
    ].sort((a, b) => a - b);
    const [lowest, next] = prices;
    expect(next).toBeGreaterThan(lowest + 1);

    await expect(
      api.products.list.query({ q, minPrice: lowest, maxPrice: lowest }),
    ).resolves.toEqual([product]);
    await expect(
      api.products.list.query({ q, minPrice: lowest + 1, maxPrice: next - 1 }),
    ).resolves.toEqual([]);
  });

  it("rejects a minimum price above the maximum and accepts equal bounds", async () => {
    await expect(
      api.products.list.query({ minPrice: 2000, maxPrice: 1999 }),
    ).rejects.toThrow("maxPrice must not be below minPrice");
    await expect(
      api.products.list.query({ minPrice: 2000, maxPrice: 1999 }),
    ).rejects.toMatchObject({
      data: {
        code: "BAD_REQUEST",
        httpStatus: 400,
        zodError: {
          fieldErrors: { maxPrice: ["maxPrice must not be below minPrice"] },
        },
      },
    });
    await expect(
      api.products.list.query({ minPrice: 2000, maxPrice: 2000 }),
    ).resolves.toEqual(expect.any(Array));
  });

  it("returns NOT_FOUND for an unknown product ID", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    await expect(api.products.byId.query({ id })).rejects.toMatchObject({
      data: { code: "NOT_FOUND", httpStatus: 404 },
    });
  });

  it("returns BAD_REQUEST for a malformed product ID", async () => {
    await expect(
      api.products.byId.query({ id: "missing" }),
    ).rejects.toMatchObject({
      data: { code: "BAD_REQUEST", httpStatus: 400 },
    });
  });

  describe("category filter", () => {
    const unknownCategory = "00000000-0000-4000-8000-000000000000";

    it("returns NOT_FOUND for a well-formed category ID that does not exist", async () => {
      await expect(
        api.products.list.query({ category: unknownCategory }),
      ).rejects.toMatchObject({
        message: "Category not found",
        data: { code: "NOT_FOUND", httpStatus: 404 },
      });
      await expect(
        api.products.list.query({ category: unknownCategory, q: "student" }),
      ).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
    });

    it("lists the products of an existing category, including for an uppercase ID", async () => {
      const [category] = await api.categories.list.query();
      const all = await api.products.list.query();
      const expected = all.filter(
        ({ categoryId }) => categoryId === category.id,
      );

      expect(expected.length).toBeGreaterThan(0);
      await expect(
        api.products.list.query({ category: category.id }),
      ).resolves.toEqual(expected);
      await expect(
        api.products.list.query({ category: category.id.toUpperCase() }),
      ).resolves.toEqual(expected);
    });

    it("returns an empty list for an existing category when no product matches", async () => {
      const [category] = await api.categories.list.query();

      await expect(
        api.products.list.query({
          category: category.id,
          q: "no such product",
        }),
      ).resolves.toEqual([]);
      await expect(
        api.products.list.query({
          category: category.id,
          minPrice: Number.MAX_SAFE_INTEGER,
        }),
      ).resolves.toEqual([]);
    });

    it("keeps BAD_REQUEST for a malformed category ID and an inverted price range", async () => {
      await expect(
        api.products.list.query({ category: "missing" }),
      ).rejects.toMatchObject({
        data: { code: "BAD_REQUEST", httpStatus: 400 },
      });
      await expect(
        api.products.list.query({
          category: unknownCategory,
          minPrice: 2000,
          maxPrice: 1999,
        }),
      ).rejects.toMatchObject({
        data: { code: "BAD_REQUEST", httpStatus: 400 },
      });
    });
  });

  describe("semantic ranking over POST", () => {
    type Product = Awaited<ReturnType<typeof api.products.list.query>>[number];

    // Queries reuse the embeddings that `pnpm db:embed` stored, so the product
    // a vector came from is its own nearest neighbour.
    const post = client(undefined, false, "POST");
    const ids = (products: Product[]) => products.map(({ id }) => id);
    const queryFor = (embedding: number[]) => ({
      profile: embeddingProfile.id,
      embedding,
    });
    const cosineDistance = (a: number[], b: number[]) => {
      const dot = a.reduce((sum, value, index) => sum + value * b[index], 0);
      const norm = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
      return 1 - dot / (norm(a) * norm(b));
    };
    let laptop: Product;
    let book: Product;
    let laptopQuery: ReturnType<typeof queryFor>;
    let bookQuery: ReturnType<typeof queryFor>;
    const stored = new Map<string, number[]>();

    beforeAll(async () => {
      [laptop] = await api.products.list.query({
        q: "ThinkPad X1 Carbon Student Edition",
      });
      [book] = await api.products.list.query({
        q: "Introduction to Algorithms (CLRS)",
      });
      for (const row of await getDb().select().from(productEmbeddings))
        stored.set(row.productId, row.embedding);
      laptopQuery = queryFor(stored.get(laptop.id) ?? []);
      bookQuery = queryFor(stored.get(book.id) ?? []);
    });

    it("ranks a product first for its own stored embedding, by cosine distance", async () => {
      const ranked = await post.products.list.query({ semantic: laptopQuery });

      expect(ranked).toHaveLength(10);
      expect(ranked[0].id).toBe(laptop.id);
      expect(ranked[0].variants.length).toBeGreaterThan(0);
      const distances = ranked.map(({ id }) =>
        cosineDistance(laptopQuery.embedding, stored.get(id) ?? []),
      );
      for (const [index, distance] of distances.slice(1).entries())
        expect(distance).toBeGreaterThanOrEqual(distances[index] - 1e-6);
    });

    it("keeps the category filter", async () => {
      const scoped = await post.products.list.query({
        semantic: bookQuery,
        category: laptop.categoryId,
      });

      expect(scoped.length).toBeGreaterThan(0);
      expect(
        scoped.every(({ categoryId }) => categoryId === laptop.categoryId),
      ).toBe(true);
      const bookCategory = await post.products.list.query({
        semantic: bookQuery,
        category: book.categoryId,
      });
      expect(bookCategory[0].id).toBe(book.id);
    });

    it("returns NOT_FOUND for an unknown category and [] for an existing one without matches", async () => {
      await expect(
        post.products.list.query({
          semantic: bookQuery,
          category: "00000000-0000-4000-8000-000000000000",
        }),
      ).rejects.toMatchObject({
        data: { code: "NOT_FOUND", httpStatus: 404 },
      });
      await expect(
        post.products.list.query({
          semantic: bookQuery,
          category: book.categoryId,
          minPrice: Number.MAX_SAFE_INTEGER,
        }),
      ).resolves.toEqual([]);
    });

    it("ranks literal matches of q ahead of the embedding order", async () => {
      const literal = await api.products.list.query({ q: laptop.name });
      expect(ids(literal)).not.toContain(book.id);

      const hybrid = await post.products.list.query({
        semantic: bookQuery,
        q: laptop.name,
      });
      expect(new Set(ids(hybrid.slice(0, literal.length)))).toEqual(
        new Set(ids(literal)),
      );
      expect(hybrid[literal.length].id).toBe(book.id);
    });

    it("falls back to the embedding order when q matches nothing or is blank", async () => {
      for (const q of ["no such product", "", "   "]) {
        const ranked = await post.products.list.query({
          semantic: bookQuery,
          q,
        });
        expect(ranked[0].id).toBe(book.id);
      }
    });

    it("paginates with limit and offset", async () => {
      const semantic = bookQuery;
      const page = await post.products.list.query({ semantic, limit: 10 });
      const first = await post.products.list.query({ semantic, limit: 1 });
      const second = await post.products.list.query({
        semantic,
        limit: 1,
        offset: 1,
      });
      expect(ids([...first, ...second])).toEqual(ids(page.slice(0, 2)));

      const rest = await post.products.list.query({ semantic, offset: 2 });
      expect(rest).toHaveLength(10);
      expect(ids(rest)).toEqual(
        ids(await post.products.list.query({ semantic, limit: 12 })).slice(2),
      );
    });

    it("still honors limit without a semantic query", async () => {
      await expect(api.products.list.query({ limit: 3 })).resolves.toHaveLength(
        3,
      );
    });

    it("rejects an oversized limit and a malformed embedding", async () => {
      const semantic = bookQuery;
      const zeros = Array.from(
        { length: embeddingProfile.dimensions },
        () => 0,
      );
      await expect(
        post.products.list.query({ semantic, limit: 101 }),
      ).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
      await expect(
        post.products.list.query({
          semantic: { ...semantic, embedding: [1] },
        }),
      ).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
      await expect(
        post.products.list.query({
          semantic: { ...semantic, embedding: zeros },
        }),
      ).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
    });
  });
});
