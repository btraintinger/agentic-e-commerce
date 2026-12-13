import type { CartLine } from "@/cart/types";
import type { NumberedProduct } from "@/catalog/numbers";
import type {
  CatalogOffer,
  CatalogProduct,
  CatalogVariant,
} from "@/catalog/types";
import { words, type ShopError } from "../views";
import {
  matchVariants,
  resolveOffer,
  resolveVariant,
  withinRange,
} from "./resolve";

/** Matches vendor names among candidate entries: exact name wins over substring. */
function matchVendor<T>(
  candidates: T[],
  vendorNameOf: (candidate: T) => string,
  vendor: string | null | undefined,
): T[] {
  const wanted = vendor?.trim().toLowerCase() ?? "";
  if (!wanted) return candidates;
  const matched = candidates.filter((candidate) =>
    vendorNameOf(candidate).toLowerCase().includes(wanted),
  );
  const exact = matched.filter(
    (candidate) => vendorNameOf(candidate).toLowerCase() === wanted,
  );
  return exact.length > 0 ? exact : matched;
}

/**
 * The cart lines of a product that fit the variant and vendor. With the
 * product data the variant is resolved first, so "16" finds the variant
 * with the attribute ram 16 and "Blue" does not mean "Light Blue". Without
 * it (after a new chat) the words of the variant name decide.
 */
export function linesOf(
  entry: NumberedProduct,
  variant: string | null | undefined,
  vendor: string | null | undefined,
  items: CartLine[],
) {
  const wanted = words(variant ?? "");
  const lines = items.filter((line) => line.productId === entry.id);
  let fits = lines;
  if (wanted.length > 0 && entry.product) {
    const offerIds = new Set(
      matchVariants(entry.product, wanted).flatMap(({ offers }) =>
        offers.map(({ id }) => id.toLowerCase()),
      ),
    );
    fits = lines.filter((line) => offerIds.has(line.offerId.toLowerCase()));
  } else if (wanted.length > 0) {
    const subset = lines.filter((line) => {
      const own = words(line.variantName);
      return wanted.every((word) => own.includes(word));
    });
    const exact = subset.filter(
      (line) => words(line.variantName).length === wanted.length,
    );
    fits = exact.length > 0 ? exact : subset;
  }
  return matchVendor(fits, (line) => line.vendorName, vendor);
}

/** Resolves the variant and offer for an addToCart call on a product with catalog data. */
export function pickOfferForAdd(
  product: CatalogProduct,
  range: NumberedProduct["range"],
  variant: string | null | undefined,
  vendor: string | null | undefined,
  heldByOffer: ReadonlyMap<string, number>,
): { variant: CatalogVariant; offer: CatalogOffer } | ShopError {
  // When variant is omitted, reuse the product's single matching in-stock cart line if any.
  if (!variant?.trim()) {
    const heldMatches = matchVendor(
      product.variants.flatMap((v) =>
        v.offers
          .filter(
            (o) => o.stock !== "NO" && heldByOffer.has(o.id.toLowerCase()),
          )
          .map((o) => ({ variant: v, offer: o })),
      ),
      ({ offer }) => offer.vendorName,
      vendor,
    );
    if (heldMatches.length === 1 && heldMatches[0]) return heldMatches[0];
  }

  const chosenVariant = resolveVariant(product, variant);
  if ("error" in chosenVariant) return chosenVariant;

  // When vendor is omitted, reuse the single in-stock cart line of this variant if any.
  if (!vendor?.trim()) {
    const heldInVariant = chosenVariant.value.offers.filter(
      (offer) =>
        offer.stock !== "NO" && heldByOffer.has(offer.id.toLowerCase()),
    );
    if (heldInVariant.length === 1 && heldInVariant[0]) {
      return { variant: chosenVariant.value, offer: heldInVariant[0] };
    }
  }

  // Any offer in stock can be named. The price range of the search only
  // decides which offer is taken when no vendor is named.
  let variantOffers = chosenVariant.value;
  if (!vendor?.trim() && range) {
    const [inRange] = withinRange(
      { ...product, variants: [variantOffers] },
      range,
    ).variants;
    if (inRange?.offers.some((item) => item.stock !== "NO"))
      variantOffers = inRange;
  }
  const offer = resolveOffer(variantOffers, vendor);
  if ("error" in offer) return offer;
  return { variant: chosenVariant.value, offer: offer.value };
}
