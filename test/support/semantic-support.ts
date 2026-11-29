import { embedCatalogText } from "@/catalog/embed-text";
import { embeddingProfile } from "@/catalog/embedding-profile";
import type { CatalogAttributes } from "@/server/db/schema";
import { client } from "./trpc-client";

export interface Product {
  id: string;
  name: string;
  description: string;
  brand: string | undefined;
  category: string;
  tags: string[];
  attributes: CatalogAttributes;
  /** Price of every offer in euro cents. */
  prices: number[];
  /** Lowest offer price in euro cents. */
  minPrice: number;
}

export interface Filters {
  /** Literal text that ranks matching products ahead of the semantic order. */
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  limit?: number;
  offset?: number;
}

export const pageSize = 100;

const queryEmbeddings = new Map<string, Promise<number[]>>();

export function embedQuery(query: string) {
  let embedding = queryEmbeddings.get(query);
  if (!embedding) {
    embedding = embedCatalogText("query", query);
    queryEmbeddings.set(query, embedding);
  }
  return embedding;
}

/**
 * Lists the prepared catalog through the in-process tRPC handler. Products
 * already carry their stored embeddings, so only queries need the model.
 */
export async function createSemanticCatalog() {
  const api = client();
  const post = client(undefined, false, "POST");
  const categoryNames = new Map(
    (await api.categories.list.query()).map(({ id, name }) => [id, name]),
  );

  type Listed = Awaited<ReturnType<typeof api.products.list.query>>[number];
  const toProduct = (listed: Listed): Product => {
    const prices = listed.variants.flatMap((variant) =>
      variant.offers.map((offer) => offer.price),
    );
    return {
      id: listed.id,
      name: listed.name,
      description: listed.description,
      brand: listed.brand,
      category: categoryNames.get(listed.categoryId) ?? listed.categoryId,
      tags: listed.tags,
      attributes: listed.attributes,
      prices,
      minPrice: Math.min(...prices),
    };
  };

  const catalog = (await api.products.list.query()).map(toProduct);
  const categoryIds = new Map(
    [...categoryNames].map(([id, name]) => [name, id]),
  );

  /** Ranked products for a query. `null` skips the semantic ranking. */
  async function search(query: string | null, filters: Filters = {}) {
    const { category, limit = pageSize, ...rest } = filters;
    const listed = await post.products.list.query({
      ...rest,
      limit,
      category: category === undefined ? undefined : categoryIds.get(category),
      semantic:
        query === null
          ? undefined
          : {
              profile: embeddingProfile.id,
              embedding: await embedQuery(query),
            },
    });
    return listed.map(toProduct);
  }

  /** The whole catalog in ranked order, fetched page by page. */
  async function fullRanking(query: string, filters: Filters = {}) {
    const ranked: Product[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const page = await search(query, { ...filters, offset });
      ranked.push(...page);
      if (page.length < pageSize) return ranked;
    }
  }

  return {
    catalog,
    search,
    fullRanking,
  };
}

export type SemanticCatalog = Awaited<ReturnType<typeof createSemanticCatalog>>;

// Readable predicates over catalog data, so expectations name what a product
// is instead of which ID it has.

export type Matcher = (product: Product) => boolean;

export const named =
  (pattern: RegExp): Matcher =>
  (product) =>
    pattern.test(product.name);
export const described =
  (pattern: RegExp): Matcher =>
  (product) =>
    pattern.test(product.description);
export const inCategory =
  (category: string): Matcher =>
  (product) =>
    product.category === category;
export const taggedAs =
  (tag: string): Matcher =>
  (product) =>
    product.tags.includes(tag);
export const fromBrand =
  (brand: string): Matcher =>
  (product) =>
    product.brand === brand;
export const withAttribute =
  (key: string, pattern: RegExp): Matcher =>
  (product) =>
    pattern.test(String(product.attributes[key] ?? ""));
export const anyOf =
  (...matchers: Matcher[]): Matcher =>
  (product) =>
    matchers.some((matches) => matches(product));
export const allOf =
  (...matchers: Matcher[]): Matcher =>
  (product) =>
    matchers.every((matches) => matches(product));
export const not =
  (matcher: Matcher): Matcher =>
  (product) =>
    !matcher(product);

export const clothing = inCategory("Campus Clothing");
export const stationery = inCategory("Textbooks & Stationery");
export const jkuMerch = inCategory("JKU Merchandise & Apparel");
export const book = allOf(
  stationery,
  (product) => "pages" in product.attributes,
);
export const laptop = allOf(
  inCategory("Electronics & Gadgets"),
  named(/laptop|thinkpad|zenbook|xps|macbook|swift 3|prestige|gram 17/i),
  not(named(/sleeve|case|lock|backpack/i)),
);
export const backpack = named(/backpack/i);
export const headphones = named(/headphones|headset/i);
export const bottle = named(/bottle|flask|nalgene/i);
export const mug = named(/mug/i);
export const winterOnly = named(
  /parka|down jacket|fleece|thermal|puffer|gloves|scarf|beanie|cashmere/i,
);
export const summerOnly = named(/summer dress|linen|sun hat|shorts/i);
export const rainGear = named(/rain|umbrella|waterproof/i);

// Expectations

export interface TopK {
  k: number;
  matches: Matcher;
}
export interface MinInTopK extends TopK {
  n: number;
}
export interface Before {
  first: Matcher;
  then: Matcher;
}
type OneOrMany<T> = T | T[];

export interface Expectation {
  /** At least one of the first `k` results matches. */
  anyOfTopK?: OneOrMany<TopK>;
  /** None of the first `k` results matches. */
  noneOfTopK?: OneOrMany<TopK>;
  /** Every one of the first `k` results matches. */
  allOfTopK?: OneOrMany<TopK>;
  /** At least `n` of the first `k` results match. */
  minInTopK?: OneOrMany<MinInTopK>;
  /** The best match of `first` ranks above the best match of `then`. */
  before?: OneOrMany<Before>;
}

export interface Case {
  name: string;
  query: string;
  expect: Expectation;
  /**
   * Set when the real model genuinely gets this wrong: what it does instead.
   * The case then runs under `it.fails`, so it flips loudly when the model or
   * the embedded text improves.
   */
  gap?: string;
}

const many = <T>(value: OneOrMany<T> | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

const rankOf = (ranked: Product[], matches: Matcher) =>
  ranked.findIndex(matches) + 1 || Infinity;
const showRank = (rank: number) =>
  Number.isFinite(rank) ? String(rank) : `>${pageSize}`;

/** Describes every violated expectation; an empty list means all hold. */
export function violations(ranked: Product[], expected: Expectation) {
  const problems: string[] = [];
  const top = (k: number) => ranked.slice(0, k);

  for (const { k, matches } of many(expected.anyOfTopK))
    if (!top(k).some(matches))
      problems.push(
        `none of the top ${k} matches (first match at rank ${showRank(rankOf(ranked, matches))})`,
      );
  for (const { k, matches } of many(expected.noneOfTopK)) {
    const hit = top(k).findIndex(matches);
    if (hit >= 0)
      problems.push(
        `top ${k} contains "${ranked[hit].name}" at rank ${hit + 1}`,
      );
  }
  for (const { k, matches } of many(expected.allOfTopK)) {
    const miss = top(k).findIndex((product) => !matches(product));
    if (miss >= 0)
      problems.push(
        `top ${k} contains "${ranked[miss].name}" at rank ${miss + 1}, which does not match`,
      );
  }
  for (const { k, n, matches } of many(expected.minInTopK)) {
    const count = top(k).filter(matches).length;
    if (count < n)
      problems.push(`only ${count} of the top ${k} match, expected ${n}`);
  }
  for (const { first, then } of many(expected.before)) {
    const a = rankOf(ranked, first);
    const b = rankOf(ranked, then);
    if (!(a < b))
      problems.push(
        `best "first" match ranks ${showRank(a)}, best "then" match ranks ${showRank(b)}`,
      );
  }
  return problems;
}
