/** What the comparison view and the model read when products are compared. */

import type { StockLevel } from "@/cart/stock";
import type { CatalogProduct } from "@/catalog/types";
import { sameValue, sharedAttributes } from "./attributes";
import type { OfferView, ProductView } from "./types";

export type AttributeValue = CatalogProduct["attributes"][string];

export interface ProductSummary {
  product: number;
  /** The cheapest offer in stock; its price and shipping tell what buying costs. */
  offer?: OfferView;
  /** The fastest delivery of any offer in stock. */
  delivery?: { min: number; max: number };
  /** The best stock level of any offer: out of stock only when none is in stock. */
  stock: StockLevel;
  variants: number;
  variantsInStock: number;
}

export interface Comparison {
  products: ProductSummary[];
  /** What every product has with the same value, in the order of the first product. */
  shared: [key: string, value: AttributeValue][];
  /** The other attributes; a product without one has `undefined`. */
  differing: { key: string; values: (AttributeValue | undefined)[] }[];
  /** Lowest in-stock price; none when the lowest is tied or nothing is in stock. */
  cheapest?: number;
  /** Fastest in-stock delivery; none when the fastest is tied or nothing is in stock. */
  fastest?: number;
}

const inStock = (offer: OfferView) => offer.stock !== "NO";

const byDelivery = (a: OfferView, b: OfferView) =>
  a.deliveryDays.max - b.deliveryDays.max ||
  a.deliveryDays.min - b.deliveryDays.min;

function summarize(product: ProductView): ProductSummary {
  const offers = product.variants.flatMap((variant) => variant.offers);
  const available = offers.filter(inStock);
  return {
    product: product.product,
    offer: [...available].sort((a, b) => a.price - b.price)[0],
    delivery: [...available].sort(byDelivery)[0]?.deliveryDays,
    stock:
      available.length === 0
        ? "NO"
        : available.some((o) => o.stock === "ALOT")
          ? "ALOT"
          : "LITTLE",
    variants: product.variants.length,
    variantsInStock: product.variants.filter((variant) =>
      variant.offers.some(inStock),
    ).length,
  };
}

/** The attributes that differ between the variants of a product, such as the size. */
const variantKeys = (product: ProductView) => {
  if (product.variants.length < 2) return [];
  const shared = sharedAttributes(product);
  return product.variants
    .flatMap((variant) => Object.keys(variant.attributes))
    .filter((key) => !(key in shared));
};

/**
 * The product's own attributes plus what its variants share. A product with
 * one variant shares all of it, except what other products vary (its one size
 * is not what the product is).
 */
function attributesOf(
  product: ProductView,
  varied: Set<string>,
): Record<string, AttributeValue> {
  const [only, ...others] = product.variants;
  const own =
    only && others.length === 0
      ? Object.fromEntries(
          Object.entries(only.attributes).filter(([key]) => !varied.has(key)),
        )
      : sharedAttributes(product);
  return { ...own, ...product.attributes };
}

/** The product number with the strictly lowest key; none on a tie or without keys. */
function uniqueBest(entries: { product: number; key?: number }[]) {
  const keyed = entries.flatMap(({ product, key }) =>
    key === undefined ? [] : [{ product, key }],
  );
  const best = Math.min(...keyed.map(({ key }) => key));
  const winners = keyed.filter(({ key }) => key === best);
  return winners.length === 1 ? winners[0]?.product : undefined;
}

export function comparisonOf(products: ProductView[]): Comparison {
  const summaries = products.map(summarize);
  const varied = new Set(products.flatMap(variantKeys));
  const attributes = products.map((product) => attributesOf(product, varied));
  const keys = [...new Set(attributes.flatMap((own) => Object.keys(own)))];
  const shared: Comparison["shared"] = [];
  const differing: Comparison["differing"] = [];
  for (const key of keys) {
    const values = attributes.map((own) => own[key]);
    const [first] = values;
    if (first !== undefined && values.every((value) => sameValue(value, first)))
      shared.push([key, first]);
    else differing.push({ key, values });
  }
  return {
    products: summaries,
    shared,
    differing,
    cheapest: uniqueBest(
      summaries.map(({ product, offer }) => ({ product, key: offer?.price })),
    ),
    fastest: uniqueBest(
      summaries.map(({ product, delivery }) => ({
        product,
        // The latest day first, so 1–3 days beats 2–2 days.
        key: delivery && delivery.max * 1000 + delivery.min,
      })),
    ),
  };
}
