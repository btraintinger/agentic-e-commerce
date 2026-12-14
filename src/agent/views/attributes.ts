/** Attributes that products or variants have in common. */

import type { CatalogProduct, CatalogVariant } from "@/catalog/types";

/** "Yes" and "No" for a flag, else the value as text. */
export const attributeText = (value: unknown) =>
  typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);

export const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The variant attributes that every variant has with the same value. */
export function sharedAttributes(product: {
  attributes: CatalogProduct["attributes"];
  variants: { attributes: CatalogVariant["attributes"] }[];
}): CatalogProduct["attributes"] {
  const [first, ...others] = product.variants;
  if (!first || others.length === 0) return {};
  return Object.fromEntries(
    Object.entries(first.attributes).filter(
      ([key, value]) =>
        // A key the product has with another value stays on the variants.
        (!(key in product.attributes) ||
          sameValue(product.attributes[key], value)) &&
        others.every((other) => sameValue(other.attributes[key], value)),
    ),
  );
}
