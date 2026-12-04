/**
 * Turns the products found by the search into what the user gets to choose from.
 *
 * For every product it picks the cheapest offer that is in stock, inside the
 * requested price range and fits the requested gender and size. Products without such
 * an offer are skipped. The first 5 hits are numbered 1..5, so the user can
 * answer "I'll take number 2".
 */

import type {
  CatalogOffer,
  CatalogProduct,
  CatalogVariant,
  ProductOption,
  SearchFilters,
} from "@/agent/types";

const maxOptions = 5;

const sizeNames: Record<string, string> = {
  "extra small": "XS",
  small: "S",
  medium: "M",
  large: "L",
  "extra large": "XL",
};

/** "Small", "s", "43" → "S", "S", "43"; the way the catalog names sizes. */
export const normalizeSize = (size: string) =>
  sizeNames[size.toLowerCase()] ?? size.toUpperCase().replace(",", ".");

/** Converts euros to cents; a missing limit stays undefined. */
export const toCents = (eur: number | null | undefined) =>
  eur == null ? undefined : Math.round(eur * 100);

type Candidate = { variant: CatalogVariant; offer: CatalogOffer };

/** Turns the first products that have a fitting offer into numbered options. */
export function toOptions(
  products: CatalogProduct[],
  filters: SearchFilters,
): ProductOption[] {
  const options: ProductOption[] = [];
  for (const product of products) {
    const best = cheapestFittingOffer(product, filters);
    if (!best) continue;
    options.push(toOption(product, best, options.length + 1));
    if (options.length === maxOptions) break;
  }
  return options;
}

function cheapestFittingOffer(
  product: CatalogProduct,
  filters: SearchFilters,
): Candidate | undefined {
  const min = toCents(filters.minPriceEur) ?? 0;
  const max = toCents(filters.maxPriceEur) ?? Number.POSITIVE_INFINITY;
  const candidates = product.variants
    .filter(
      (variant) =>
        matchesGender(variant, filters.gender) &&
        matchesSize(variant, filters.size),
    )
    .flatMap((variant) =>
      variant.offers
        .filter((offer) => isBuyableWithin(offer, min, max))
        .map((offer) => ({ variant, offer })),
    );
  return candidates.sort((a, b) => a.offer.price - b.offer.price)[0];
}

function matchesGender(
  variant: CatalogVariant,
  gender: SearchFilters["gender"],
) {
  const variantGender = variant.attributes.gender;
  return (
    gender == null ||
    variantGender === undefined ||
    variantGender === gender ||
    variantGender === "unisex"
  );
}

/** A variant without a size fits every size. */
function matchesSize(variant: CatalogVariant, size: SearchFilters["size"]) {
  const variantSize: unknown = variant.attributes.size;
  return (
    size == null ||
    (typeof variantSize !== "string" && typeof variantSize !== "number") ||
    normalizeSize(String(variantSize)) === normalizeSize(size)
  );
}

const isBuyableWithin = (offer: CatalogOffer, min: number, max: number) =>
  offer.stock !== "NO" && offer.price >= min && offer.price <= max;

function toOption(
  product: CatalogProduct,
  { variant, offer }: Candidate,
  number: number,
): ProductOption {
  return {
    number,
    productId: product.id,
    offerId: offer.id,
    name: product.name,
    variantName: variant.name,
    price: offer.price,
  };
}
