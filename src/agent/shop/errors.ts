import type { CartLine } from "@/cart/types";
import type { ShopError } from "../views/types";

export const stockError = (
  name: string,
  variant: string,
  max: number,
): ShopError => ({
  error: `Only ${max} of ${name} (${variant}) available.`,
});

export const ambiguousLinesError = (fits: CartLine[]): ShopError => ({
  error: `Several cart lines of ${fits[0]?.productName} fit. Name the variant and the vendor: ${fits.map((fit) => `"${fit.variantName}" from ${fit.vendorName}`).join("; ")}.`,
});

export function unknownProduct(
  number: number,
  last: number,
  hasCartItems: boolean,
): ShopError {
  const known =
    last === 0
      ? hasCartItems
        ? "Use viewCart to see items in the cart or searchProducts to find products."
        : "No product was found yet; search first."
      : `Known: ${last === 1 ? "1" : `1–${last}`}.`;
  return { error: `No product ${number}. ${known}` };
}
