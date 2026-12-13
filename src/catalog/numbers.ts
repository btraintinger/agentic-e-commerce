/** The product numbers of a chat: they only count up and are never reused. */

import type { CatalogOffer, CatalogProduct, CatalogVariant } from "./types";

/** The price limits of a search in euro cents. */
export interface PriceRange {
  min?: number;
  max?: number;
}

export interface NumberedProduct {
  number: number;
  id: string;
  /** The latest data fetched for the product, if any. */
  product?: CatalogProduct;
  /** The price range of the search that found it; used when no vendor is named. */
  range?: PriceRange;
}

export function createNumbers() {
  const byNumber = new Map<number, NumberedProduct>();
  const byId = new Map<string, NumberedProduct>();
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    /** The number of a product; a product found again keeps its number. */
    assign(id: string, product?: CatalogProduct, range?: PriceRange): number {
      let entry = byId.get(id);
      let added = false;
      if (!entry) {
        entry = { number: byNumber.size + 1, id };
        byNumber.set(entry.number, entry);
        byId.set(id, entry);
        added = true;
      }
      if (product) {
        entry.product = product;
        entry.range = range;
      }
      if (added) notify();
      return entry.number;
    },
    /** The number of a product, if it has one; assigns nothing. */
    find: (id: string): number | undefined => byId.get(id)?.number,
    lookup: (number: number): NumberedProduct | undefined =>
      byNumber.get(number),
    /** Finds an offer across stored numbered products by offer id, case-insensitively. */
    findOffer(offerId: string):
      | {
          product: CatalogProduct;
          variant: CatalogVariant;
          offer: CatalogOffer;
        }
      | undefined {
      const target = offerId.toLowerCase();
      for (const { product } of byNumber.values()) {
        if (!product) continue;
        for (const variant of product.variants) {
          for (const offer of variant.offers) {
            if (offer.id.toLowerCase() === target) {
              return { product, variant, offer };
            }
          }
        }
      }
      return undefined;
    },
    /** The highest number given so far; 0 before the first product. */
    last: () => byNumber.size,
    /** Subscribes to product number assignments and resets. */
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset() {
      if (byNumber.size === 0) return;
      byNumber.clear();
      byId.clear();
      notify();
    },
  };
}

export type Numbers = ReturnType<typeof createNumbers>;
