/** Attributes that products or variants have in common. */

import type { CatalogProduct, CatalogVariant } from "@/catalog/types";
import type { VariantView } from "./types";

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

const clothingSizes = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
  "XXXXL",
];

/** The words of the size attribute, else of the variant name. */
function sizeWords(variant: VariantView) {
  const size = variant.attributes.size;
  const text =
    typeof size === "string" || typeof size === "number"
      ? `${size}`
      : variant.name;
  return (
    text
      .toUpperCase()
      // "42,5" is a decimal; "1,000" and "38,39" are not.
      .replace(/\b(\d+),(\d)\b/g, "$1.$2")
      .split(/[^\p{L}\p{N}.]+/u)
      .filter(Boolean)
      .map((word) =>
        word.replace(/^(\d)XL$/, (_, n: string) => `${"X".repeat(Number(n))}L`),
      )
  );
}

function clothingRank(variant: VariantView) {
  const ranks = sizeWords(variant)
    .map((word) => clothingSizes.indexOf(word))
    .filter((rank) => rank >= 0);
  return ranks.at(-1);
}

function numericSize(variant: VariantView) {
  const numbers = sizeWords(variant)
    .filter((word) => /^\d+(\.\d+)?$/.test(word))
    .map(Number);
  return numbers.at(-1);
}

/**
 * Clothing sizes from XXS to XXXXL (also written 2XL to 4XL), numeric sizes
 * ascending, else the order the variants came in.
 */
export function sortVariants(variants: VariantView[]): VariantView[] {
  const sorted = (rank: (variant: VariantView) => number | undefined) => {
    const ranks = variants.map(rank);
    if (ranks.some((value) => value === undefined)) return undefined;
    return variants
      .map((variant, index) => ({ variant, index, rank: ranks[index] ?? 0 }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(({ variant }) => variant);
  };
  return sorted(clothingRank) ?? sorted(numericSize) ?? variants;
}

const units: Record<string, number> = { kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 };

/** "256GB" and "1TB" as bytes, so 256GB < 512GB < 1TB. */
function amount(text: string): number | undefined {
  const match = /^(\d+(?:[.,]\d+)?)\s*(kb|mb|gb|tb)$/i.exec(text.trim());
  const [, digits, unit] = match ?? [];
  return digits && unit
    ? Number(digits.replace(",", ".")) * (units[unit.toLowerCase()] ?? 1)
    : undefined;
}

const byValue = (a: string, b: string) => {
  const [x, y] = [amount(a), amount(b)];
  return x !== undefined && y !== undefined
    ? x - y
    : a.localeCompare(b, "en", { numeric: true });
};

/**
 * The distinct values of an attribute in a fixed order, whatever order they
 * came in: sizes as the cards sort them, storage by amount, others by name.
 */
export function sortedValues(key: string, values: Iterable<string>): string[] {
  const distinct = [...new Set(values)].sort(byValue);
  if (key !== "size") return distinct;
  return sortVariants(
    distinct.map((value) => ({
      name: value,
      attributes: { size: value },
      offers: [],
    })),
  ).map(({ name }) => name);
}
