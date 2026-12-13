/** Shared TanStack Query definition and line extraction for cart quotes. */

import type { CartItem, CartLine, ValidateResponse } from "./types";

export const emptyQuote: ValidateResponse = {
  valid: true,
  issues: [],
  shipments: [],
  totals: { items: 0, shipping: 0, discount: 0, grand: 0 },
  deliveryDays: null,
  packageCount: 0,
};

export const cartQuoteKey = (items: readonly CartItem[]) =>
  ["cart", "quote", items] as const;

export function cartQuoteOptions(
  items: CartItem[],
  validate: (input: { items: CartItem[] }) => Promise<ValidateResponse>,
) {
  return {
    queryKey: cartQuoteKey(items),
    queryFn: () =>
      items.length === 0 ? Promise.resolve(emptyQuote) : validate({ items }),
    enabled: items.length > 0,
  };
}

/**
 * Every cart line the server knows about: quoted shipment items plus
 * known-offer issues (e.g. out of stock), so unavailable items can still be
 * identified and removed even in a fresh chat.
 */
export function cartLines(quote: ValidateResponse): CartLine[] {
  const lines: CartLine[] = quote.shipments.flatMap(
    ({ vendorName, items: shipmentItems }) =>
      shipmentItems.map((item) => ({
        offerId: item.offerId,
        productId: item.productId,
        productName: item.productName,
        variantName: item.variantName,
        vendorName,
        quantity: item.quantity,
        maxQuantity: item.maxQuantity,
      })),
  );
  const seen = new Set(lines.map((line) => line.offerId.toLowerCase()));
  for (const issue of quote.issues) {
    if (
      !issue.offerId ||
      !issue.productId ||
      !issue.productName ||
      !issue.variantName ||
      !issue.vendorName
    )
      continue;
    const key = issue.offerId.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push({
      offerId: issue.offerId,
      productId: issue.productId,
      productName: issue.productName,
      variantName: issue.variantName,
      vendorName: issue.vendorName,
      quantity: issue.quantity ?? 0,
      maxQuantity: issue.maxQuantity ?? 0,
      issue: issue.message,
    });
  }
  return lines;
}
