import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { groups } from "../support/semantic-cases";
import {
  createSemanticCatalog,
  embedQuery,
  laptop,
  summerOnly,
  violations,
  type Product,
  type SemanticCatalog,
} from "../support/semantic-support";

vi.mock("server-only", () => ({}));

// Reads the prepared database, whose products `pnpm db:embed` embedded, and
// embeds only each query with the real model. It asserts on ranks, never on
// scores: a score changes with the CPU, a rank only changes when the model or
// the embedded text does.

describe.skipIf(!process.env.TEST_DATABASE_URL)("semantic search", () => {
  const verbose = process.env.SEMANTIC_VERBOSE === "1";

  let catalog: SemanticCatalog;
  const summary = new Map<string, { top: string[]; statuses: Set<string> }>();

  beforeAll(async () => {
    catalog = await createSemanticCatalog();
    expect(catalog.catalog).toHaveLength(201);
  });

  afterAll(() => {
    if (!verbose || summary.size === 0) return;
    const lines = [...summary].map(([query, { top, statuses }]) => {
      const status = [...statuses].join("+").padEnd(9);
      return `${status} ${JSON.stringify(query).padEnd(44)} ${top.join(" | ")}`;
    });
    process.stdout.write(
      `\nSemantic search: query, then the 10 best products\n` +
        `${lines.join("\n")}\n` +
        `(pass = expectation holds, gap = known model limit)\n`,
    );
  });

  function describeRanking(ranked: Product[]) {
    return ranked
      .slice(0, 10)
      .map(
        (product, index) =>
          `${index + 1}. ${product.name} [${product.category}]`,
      )
      .join("\n");
  }

  const ids = (products: Product[]) => products.map(({ id }) => id);

  for (const group of groups) {
    describe(group.title, () => {
      for (const testCase of group.cases) {
        // A case with a `gap` must keep failing. When it starts passing, Vitest
        // reports "Expect test to fail": delete its `gap` if the model or the
        // embedded text improved, or relax its `k` if it only flips on some CPUs.
        const run = testCase.gap ? it.fails : it;
        run(testCase.name, async () => {
          const ranked = await catalog.search(testCase.query);
          const problems = violations(ranked, testCase.expect);

          const row = summary.get(testCase.query) ?? {
            top: ranked.slice(0, 10).map(({ name }) => name),
            statuses: new Set<string>(),
          };
          row.statuses.add(
            problems.length === 0
              ? testCase.gap
                ? "gap-closed"
                : "pass"
              : testCase.gap
                ? "gap"
                : "FAIL",
          );
          summary.set(testCase.query, row);

          expect(
            problems,
            `${JSON.stringify(testCase.query)}${testCase.gap ? ` (known gap: ${testCase.gap})` : ""}\n${describeRanking(ranked)}`,
          ).toEqual([]);
        });
      }
    });
  }

  // Robustness: with no similarity threshold, every query, however odd, must
  // return the whole catalog as a ranked list instead of an error or nothing.
  describe("robustness", () => {
    const veryLong = Array.from(
      { length: 120 },
      (_, index) => `laptop${index}`,
    ).join(" ");
    const odd = [
      ["empty", ""],
      ["whitespace only", "   \t\n "],
      ["single character", "a"],
      ["gibberish", "asdfghjkl"],
      ["emoji", "😀🎒🔥"],
      ["numbers only", "12345"],
      ["very long (about 1000 characters)", veryLong],
      ["SQL injection", "'; DROP TABLE products; --"],
      ["quotes and backslashes", `"quoted" 'text' \\ % _`],
      ["a stop word", "the"],
      ["only stop words", "and the of"],
      ["an absent German word", "Stühle"],
      ["an absent product (refrigerator)", "refrigerator"],
      ["another absent product (car tyres)", "car tyres"],
    ] as const;

    it("uses a query of about 1000 characters", () => {
      expect(veryLong.length).toBeGreaterThan(900);
    });

    it.each(odd)("ranks the whole catalog for %s", async (_label, query) => {
      const ranked = await catalog.fullRanking(query);
      expect(ranked).toHaveLength(catalog.catalog.length);
      expect(new Set(ids(ranked)).size).toBe(ranked.length);
      expect(new Set(ids(ranked))).toEqual(new Set(ids(catalog.catalog)));
    });

    it("treats an injection-looking literal q as plain text", async () => {
      const q = "'; DROP TABLE products; --";
      const ranked = await catalog.fullRanking("laptop", { q });
      expect(ranked).toHaveLength(catalog.catalog.length);
    });
  });

  // Determinism: the same input must give the same order, so pagination is
  // stable and the frontend does not reshuffle results between requests.
  describe("determinism and pagination", () => {
    it("returns the same order for the same query twice", async () => {
      const first = await catalog.fullRanking("summer outfit");
      const second = await catalog.fullRanking("summer outfit");
      expect(ids(second)).toEqual(ids(first));
    });

    it("pages with limit and offset without duplicates or gaps", async () => {
      const whole = await catalog.fullRanking("what to wear to hike");
      const paged: Product[] = [];
      for (let offset = 0; offset < whole.length; offset += 25) {
        paged.push(
          ...(await catalog.search("what to wear to hike", {
            limit: 25,
            offset,
          })),
        );
      }
      expect(paged).toHaveLength(whole.length);
      expect(new Set(ids(paged)).size).toBe(paged.length);
      expect(ids(paged)).toEqual(ids(whole));
    });

    it("returns an empty page beyond the last product", async () => {
      await expect(
        catalog.search("laptop", { offset: catalog.catalog.length }),
      ).resolves.toEqual([]);
    });

    it("returns the identical ranking for a query padded with whitespace", async () => {
      const plain = await catalog.search("laptop", { limit: 10 });
      for (const padded of ["   laptop   ", "\n\tlaptop \t"]) {
        const ranked = await catalog.search(padded, { limit: 10 });
        expect(ids(ranked)).toEqual(ids(plain));
        const [a, b] = await Promise.all([
          embedQuery("laptop"),
          embedQuery(padded),
        ]);
        const cosine = a.reduce(
          (sum, value, index) => sum + value * b[index],
          0,
        );
        expect(cosine).toBeGreaterThan(0.9999);
      }
    });

    it("returns the same top five for an NFC and an NFD spelling", async () => {
      const nfc = "Kopfh\u00f6rer";
      const nfd = nfc.normalize("NFD");
      expect(nfd).not.toBe(nfc);
      const composed = await catalog.search(nfc, { limit: 5 });
      const decomposed = await catalog.search(nfd, { limit: 5 });
      expect(ids(decomposed)).toEqual(ids(composed));
    });

    // The model does not understand superlatives: both queries rank alike.
    it.fails(
      "ranks cheapest and most expensive laptop differently",
      async () => {
        const [cheapest] = await catalog.search("cheapest laptop", {
          limit: 1,
        });
        const [dearest] = await catalog.search("most expensive laptop", {
          limit: 1,
        });
        expect(cheapest.id).not.toBe(dearest.id);
      },
    );
  });

  // Hybrid: literal q ranks first, filters narrow the candidates, and the
  // semantic order decides inside each group.
  describe("literal q, filters and the semantic order", () => {
    const literal = (product: Product, q: string) =>
      [product.name, product.description, product.brand ?? "", ...product.tags]
        .join("\n")
        .toLowerCase()
        .includes(q.toLowerCase());

    it("lists literal matches first and orders both groups semantically", async () => {
      const q = "NIKE";
      const semantic = await catalog.fullRanking("shoes");
      const matching = semantic.filter((product) => literal(product, q));
      expect(matching.length).toBeGreaterThan(0);
      expect(matching.length).toBeLessThan(semantic.length);

      const hybrid = await catalog.fullRanking("shoes", { q });

      expect(ids(hybrid)).toEqual([
        ...ids(matching),
        ...ids(semantic.filter((product) => !literal(product, q))),
      ]);
      expect(literal(hybrid[0], q)).toBe(true);
    });

    it("does not drop products when q matches nothing or is blank", async () => {
      const semantic = await catalog.fullRanking("shoes");
      for (const q of ["zzzzqqxx", "   "]) {
        const hybrid = await catalog.fullRanking("shoes", { q });
        expect(ids(hybrid)).toEqual(ids(semantic));
      }
    });

    it("restricts the semantic ranking to a category", async () => {
      const semantic = await catalog.fullRanking("summer outfit");
      const scoped = await catalog.fullRanking("summer outfit", {
        category: "Campus Clothing",
      });
      const expected = semantic.filter(
        (product) => product.category === "Campus Clothing",
      );
      expect(expected.length).toBeGreaterThan(10);
      expect(ids(scoped)).toEqual(ids(expected));
      expect(summerOnly(scoped[0])).toBe(true);
    });

    it("returns only products with an offer in the price range, in semantic order", async () => {
      const semantic = await catalog.fullRanking("headphones");
      const range = { minPrice: 20_000, maxPrice: 30_000 };
      const expected = semantic.filter((product) =>
        product.prices.some(
          (price) => price >= range.minPrice && price <= range.maxPrice,
        ),
      );
      expect(expected.length).toBeGreaterThan(5);
      expect(expected.length).toBeLessThan(semantic.length);

      const ranked = await catalog.fullRanking("headphones", range);

      expect(ids(ranked)).toEqual(ids(expected));
    });

    it("combines laptop under 1000 euro with maxPrice to fix what the model ignores", async () => {
      const maxPrice = 100_000;
      const ranked = await catalog.search("laptop under 1000 euro", {
        maxPrice,
      });
      expect(ranked.every((product) => product.minPrice <= maxPrice)).toBe(
        true,
      );
      const cheapLaptops = catalog.catalog.filter(
        (product) => laptop(product) && product.minPrice <= maxPrice,
      );
      expect(cheapLaptops.length).toBeGreaterThan(0);
      expect(new Set(ids(ranked.slice(0, cheapLaptops.length)))).toEqual(
        new Set(ids(cheapLaptops)),
      );
    });

    it("combines literal q, category and price in one request", async () => {
      const ranked = await catalog.search("warm", {
        q: "jacket",
        category: "Campus Clothing",
        maxPrice: 9_000,
      });
      expect(ranked.length).toBeGreaterThan(0);
      const matching = ranked.filter((product) => literal(product, "jacket"));
      expect(matching.length).toBeGreaterThan(0);
      expect(ids(ranked.slice(0, matching.length))).toEqual(ids(matching));
      expect(
        ranked.every(
          (product) =>
            product.category === "Campus Clothing" &&
            product.prices.some((price) => price <= 9_000),
        ),
      ).toBe(true);
    });
  });

  // Offset must keep walking the same combined order, including across the
  // border between the literal matches and the rest.
  describe("literal q with offset", () => {
    const literal = (product: Product, q: string) =>
      [product.name, product.description, product.brand ?? "", ...product.tags]
        .join("\n")
        .toLowerCase()
        .includes(q.toLowerCase());

    it.each(["zzzzqqxx", "NIKE"])(
      "pages q=%s without gaps or duplicates",
      async (q) => {
        const whole = await catalog.fullRanking("shoes", { q });
        const matching = whole.filter((product) => literal(product, q)).length;
        const paged: Product[] = [];
        for (let offset = 0; offset < whole.length; offset += 4)
          paged.push(
            ...(await catalog.search("shoes", { q, limit: 4, offset })),
          );
        expect(ids(paged)).toEqual(ids(whole));
        if (q === "zzzzqqxx") expect(matching).toBe(0);
        else expect(matching).toBeGreaterThan(4);
      },
    );

    it("returns an empty page when the offset is past the last product", async () => {
      await expect(
        catalog.search("shoes", { q: "zzzzqqxx", offset: 500 }),
      ).resolves.toEqual([]);
    });
  });

  // Round trip: the exact product name is the easiest query there is. A product
  // whose name is the beginning of another name cannot always come first.
  describe("exact product names", () => {
    let ranks: { product: Product; rank: number }[];
    const isPrefixOfAnother = (product: Product) =>
      catalog.catalog.some(
        (other) =>
          other.id !== product.id &&
          other.name.toLowerCase().startsWith(product.name.toLowerCase()),
      );

    beforeAll(async () => {
      ranks = [];
      for (const product of catalog.catalog) {
        const ranked = await catalog.search(product.name, { limit: 10 });
        ranks.push({
          product,
          rank: ranked.findIndex(({ id }) => id === product.id) + 1 || Infinity,
        });
      }
    });

    it("finds every product in the top three by its own name", () => {
      expect(
        ranks.filter(({ rank }) => rank > 3).map(({ product }) => product.name),
      ).toEqual([]);
    });

    it("ranks every product first by its own name, except a name that begins another name", () => {
      expect(
        ranks
          .filter(
            ({ product, rank }) => rank !== 1 && !isPrefixOfAnother(product),
          )
          .map(({ product }) => product.name),
      ).toEqual([]);
    });

    it.fails("ranks a name that begins another name first", () => {
      // 'JKU T-Shirt Classic' loses to the longer 'JKU T-Shirt Classic Black'.
      expect(
        ranks
          .filter(
            ({ product, rank }) => rank !== 1 && isPrefixOfAnother(product),
          )
          .map(({ product }) => product.name),
      ).toEqual([]);
    });
  });
});
