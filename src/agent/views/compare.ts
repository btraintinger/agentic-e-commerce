/** What the comparison view and the model read when products are compared. */

import type { StockLevel } from "@/cart/stock";
import { attributeText } from "./attributes";
import type { OfferView, ProductView } from "./types";

export interface ProductSummary {
  product: number;
  /**
   * The cheapest offer in stock (the faster one on equal prices). Price,
   * shipping, delivery and vendor all come from this one offer.
   */
  offer?: OfferView;
  /** The best stock level of any offer: out of stock only when none is in stock. */
  stock: StockLevel;
  variants: number;
  variantsInStock: number;
}

export interface Comparison {
  products: ProductSummary[];
  /** What every product shows with the same text, in the order of the first product. */
  shared: [key: string, text: string][];
  /** The other attributes; a product without one has `undefined`. */
  differing: { key: string; values: (string | undefined)[] }[];
  /**
   * The products with the lowest price of their cheapest offer: one, or
   * several on a tie. Empty unless at least two products have a price.
   */
  cheapest: number[];
  /** The products with the earliest delivery of that offer, by the latest day, then the earliest. */
  fastest: number[];
}

const inStock = (offer: OfferView) => offer.stock !== "NO";

const byDelivery = (a: OfferView, b: OfferView) =>
  a.deliveryDays.max - b.deliveryDays.max ||
  a.deliveryDays.min - b.deliveryDays.min;

function summarize(product: ProductView): ProductSummary {
  const available = product.variants
    .flatMap((variant) => variant.offers)
    .filter(inStock);
  return {
    product: product.product,
    offer: [...available].sort(
      (a, b) => a.price - b.price || byDelivery(a, b),
    )[0],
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

const maxListed = 4;

/**
 * What a product shows for an attribute: its own value, else the distinct
 * values of its variants (the sizes it comes in), a few of them.
 */
function attributeTexts(product: ProductView): Map<string, string> {
  const texts = new Map<string, string>();
  for (const [key, value] of Object.entries(product.attributes))
    texts.set(key, attributeText(value));
  const listed = new Map<string, Set<string>>();
  for (const variant of product.variants)
    for (const [key, value] of Object.entries(variant.attributes)) {
      if (texts.has(key)) continue;
      listed.set(
        key,
        (listed.get(key) ?? new Set<string>()).add(attributeText(value)),
      );
    }
  for (const [key, values] of listed) {
    const all = [...values];
    texts.set(
      key,
      all.length > maxListed
        ? `${all.slice(0, maxListed).join(", ")} +${all.length - maxListed} more`
        : all.join(", "),
    );
  }
  return texts;
}

/** The numbers of the products with the lowest key; none without two keys to compare. */
function lowest(entries: { product: number; key?: number }[]): number[] {
  const keyed = entries.flatMap(({ product, key }) =>
    key === undefined ? [] : [{ product, key }],
  );
  if (keyed.length < 2) return [];
  const best = Math.min(...keyed.map(({ key }) => key));
  return keyed.filter(({ key }) => key === best).map(({ product }) => product);
}

export function comparisonOf(products: ProductView[]): Comparison {
  const summaries = products.map(summarize);
  const texts = products.map(attributeTexts);
  const keys = [...new Set(texts.flatMap((own) => [...own.keys()]))];
  const shared: Comparison["shared"] = [];
  const differing: Comparison["differing"] = [];
  for (const key of keys) {
    const values = texts.map((own) => own.get(key));
    const [first] = values;
    if (first !== undefined && values.every((value) => value === first))
      shared.push([key, first]);
    else differing.push({ key, values });
  }
  return {
    products: summaries,
    shared,
    differing,
    cheapest: lowest(
      summaries.map(({ product, offer }) => ({ product, key: offer?.price })),
    ),
    fastest: lowest(
      summaries.map(({ product, offer }) => ({
        product,
        key: offer && offer.deliveryDays.max * 1000 + offer.deliveryDays.min,
      })),
    ),
  };
}
