/** What the comparison view and the model read when products are compared. */

import type { StockLevel } from "@/cart/stock";
import { attributeText, sameValue, sortedValues } from "./attributes";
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

const maxListed = 5;

/**
 * What a product shows for an attribute, as a sorted list: its own value, else
 * the distinct values of its variants (the sizes it comes in).
 */
function attributeValues(product: ProductView): Map<string, string[]> {
  const values = new Map<string, string[]>();
  for (const [key, value] of Object.entries(product.attributes))
    values.set(key, [attributeText(value)]);
  const listed = new Map<string, string[]>();
  for (const variant of product.variants)
    for (const [key, value] of Object.entries(variant.attributes))
      if (!values.has(key))
        listed.set(key, [...(listed.get(key) ?? []), attributeText(value)]);
  for (const [key, all] of listed) values.set(key, sortedValues(key, all));
  return values;
}

/** All values up to five, else the first four and how many more there are. */
const shown = (values: string[]) =>
  values.length > maxListed
    ? `${values.slice(0, maxListed - 1).join(", ")} +${values.length - maxListed + 1} more`
    : values.join(", ");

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
  const attributes = products.map(attributeValues);
  const keys = [...new Set(attributes.flatMap((own) => [...own.keys()]))];
  const shared: Comparison["shared"] = [];
  const differing: Comparison["differing"] = [];
  for (const key of keys) {
    const lists = attributes.map((own) => own.get(key));
    const [first] = lists;
    // Equal on the full lists, not on what the truncated text shows.
    if (first !== undefined && lists.every((list) => sameValue(list, first)))
      shared.push([key, shown(first)]);
    else
      differing.push({
        key,
        values: lists.map((list) => list && shown(list)),
      });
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
