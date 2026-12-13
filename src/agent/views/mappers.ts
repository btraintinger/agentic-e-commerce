/** Mappers from catalog and cart responses to structured agent views. */

import type { ValidateResponse } from "@/cart/types";
import type {
  CatalogCategory,
  CatalogOffer,
  CatalogProduct,
} from "@/catalog/types";
import type { CartView, CategoryView, OfferView, ProductView } from "./types";

function offerView(offer: CatalogOffer): OfferView {
  return {
    id: offer.id,
    vendor: offer.vendorName,
    price: offer.price,
    shippingCost: offer.shippingCost,
    ...(offer.freeShippingThreshold == null
      ? {}
      : { freeShippingThreshold: offer.freeShippingThreshold }),
    deliveryDays: offer.deliveryDays,
    stock: offer.stock,
  };
}

/** The category as the model reads it, without its id. */
export function categoryView(category: CatalogCategory): CategoryView {
  return {
    name: category.name,
    description: category.description,
  };
}

/** The product with its number, all variants and all offers sorted cheapest first. */
export function productView(
  number: number,
  product: CatalogProduct,
): ProductView {
  return {
    product: number,
    name: product.name,
    ...(product.brand ? { brand: product.brand } : {}),
    description: product.description,
    tags: product.tags,
    attributes: product.attributes,
    variants: product.variants.map((variant) => ({
      name: variant.name,
      attributes: variant.attributes,
      offers: [...variant.offers]
        .sort((a, b) => a.price - b.price)
        .map(offerView),
    })),
  };
}

/** The result of cart.validate with names and product numbers, keeping numeric values. */
export function cartView(
  response: ValidateResponse,
  numberOf: (productId: string) => number,
): CartView {
  const known = new Map(
    response.shipments.flatMap(({ items }) =>
      items.map((item) => [item.offerId.toLowerCase(), item] as const),
    ),
  );
  const issues = response.issues.map((issue) => {
    const { message, offerId } = issue;
    if (issue.productId && issue.productName && issue.variantName) {
      const label = `#${numberOf(issue.productId)} ${issue.productName} (${issue.variantName})`;
      return offerId ? message.split(offerId).join(label) : message;
    }
    const item = offerId ? known.get(offerId.toLowerCase()) : undefined;
    return offerId && item
      ? message
          .split(offerId)
          .join(
            `#${numberOf(item.productId)} ${item.productName} (${item.variantName})`,
          )
      : message;
  });
  return {
    valid: response.valid,
    shipments: response.shipments.map((shipment) => ({
      vendor: shipment.vendorName,
      items: shipment.items.map((item) => ({
        product: numberOf(item.productId),
        name: item.productName,
        variant: item.variantName,
        price: item.unitPrice,
        quantity: item.quantity,
        total: item.lineTotal,
      })),
      subtotal: shipment.itemsSubtotal,
      shippingCost: shipment.shippingCost,
      ...(shipment.freeShippingMissing
        ? { freeShippingMissing: shipment.freeShippingMissing }
        : {}),
      ...(shipment.packageTax > 0 ? { packageTax: shipment.packageTax } : {}),
      deliveryDays: shipment.deliveryDays,
    })),
    totals: {
      items: response.totals.items,
      shippingAndPackageTax: response.totals.shipping,
      grand: response.totals.grand,
    },
    ...(response.deliveryDays ? { deliveryDays: response.deliveryDays } : {}),
    packageCount: response.packageCount,
    issues,
  };
}
