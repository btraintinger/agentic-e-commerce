/** Price filtering and variant/offer resolution for shop actions. */

import type { PriceRange } from "@/catalog/numbers";
import type {
  CatalogOffer,
  CatalogProduct,
  CatalogVariant,
} from "@/catalog/types";
import { words, type Resolved } from "../views";

/** Converts euros to cents; a missing limit stays undefined. */
export const toCents = (eur: number | null | undefined) =>
  eur == null ? undefined : Math.round(eur * 100);

const inStock = (offer: CatalogOffer) => offer.stock !== "NO";
const hasStock = (variant: CatalogVariant) => variant.offers.some(inStock);

/** Whether some offer of the product lies within the price range. */
export function hasOfferWithin(
  product: CatalogProduct,
  min = 0,
  max = Number.POSITIVE_INFINITY,
) {
  return product.variants.some((variant) =>
    variant.offers.some((offer) => offer.price >= min && offer.price <= max),
  );
}

/** The product with only the offers inside the price range. */
export function withinRange(
  product: CatalogProduct,
  { min = 0, max = Number.POSITIVE_INFINITY }: PriceRange = {},
): CatalogProduct {
  return {
    ...product,
    variants: product.variants
      .map((variant) => ({
        ...variant,
        offers: variant.offers.filter(
          (offer) => offer.price >= min && offer.price <= max,
        ),
      }))
      .filter((variant) => variant.offers.length > 0),
  };
}

const variantWords = (variant: CatalogVariant) =>
  new Set([
    ...words(variant.name),
    ...Object.values(variant.attributes).flatMap((value) =>
      typeof value === "boolean" ? [] : words(String(value)),
    ),
  ]);

/**
 * The variants whose name or attribute values contain all the words. When
 * some of them have exactly these words as their name ("Blue" next to
 * "Light Blue"), only those are meant.
 */
export function matchVariants(
  product: CatalogProduct,
  wanted: string[],
): CatalogVariant[] {
  const fits = product.variants.filter((variant) => {
    const known = variantWords(variant);
    return wanted.every((word) => known.has(word));
  });
  const exact = fits.filter((variant) => {
    const own = words(variant.name);
    return (
      own.length === wanted.length && wanted.every((word) => own.includes(word))
    );
  });
  return exact.length > 0 ? exact : fits;
}

const quoted = (names: string[]) => names.map((name) => `"${name}"`).join(", ");

/**
 * The variant the model names by its name or attribute values, in any order
 * and case. Without a name, the only variant that can be bought.
 */
export function resolveVariant(
  product: CatalogProduct,
  query: string | null | undefined,
): Resolved<CatalogVariant> {
  const stocked = product.variants.filter(hasStock);
  const wanted = words(query ?? "");
  const listing = `Variants: ${quoted(stocked.map(({ name }) => name))}.`;

  if (wanted.length === 0) {
    const [only] = stocked;
    if (stocked.length === 1 && only) return { value: only };
    if (!only) return { error: `${product.name} is sold out.` };
    return { error: `Which variant of ${product.name}? ${listing}` };
  }

  let candidates = matchVariants(product, wanted);
  if (candidates.length === 0)
    return {
      error: `${product.name} has no variant "${query}". ${listing}`,
    };
  if (candidates.length > 1) {
    const buyable = candidates.filter(hasStock);
    if (buyable.length > 0) candidates = buyable;
  }
  const [variant] = candidates;
  if (candidates.length > 1 || !variant)
    return {
      error: `"${query}" fits several variants of ${product.name}: ${quoted(candidates.map(({ name }) => name))}.`,
    };
  if (!hasStock(variant))
    return { error: `${product.name} (${variant.name}) is sold out.` };
  return { value: variant };
}

/**
 * The offer of the vendor the model names (part of the name is enough), else
 * the cheapest offer that can be bought.
 */
export function resolveOffer(
  variant: CatalogVariant,
  vendor: string | null | undefined,
): Resolved<CatalogOffer> {
  const wanted = vendor?.trim().toLowerCase() ?? "";
  let named = variant.offers.filter((offer) =>
    offer.vendorName.toLowerCase().includes(wanted),
  );
  // "Acme" also fits "Acme Outdoor": the exact name wins.
  const exact = named.filter(
    (offer) => offer.vendorName.toLowerCase() === wanted,
  );
  if (exact.length > 0) named = exact;
  const all = quoted([
    ...new Set(variant.offers.map((offer) => offer.vendorName)),
  ]);
  if (named.length === 0)
    return {
      error: `${variant.name} is not sold by "${vendor}". Vendors: ${all}.`,
    };
  const [cheapest] = named.filter(inStock).sort((a, b) => a.price - b.price);
  if (!cheapest)
    return {
      error: wanted
        ? `${variant.name} is sold out at ${quoted([...new Set(named.map((offer) => offer.vendorName))])}.`
        : `${variant.name} is sold out.`,
    };
  return { value: cheapest };
}
