import { expect, test } from "vitest";
import { cartLines } from "@/cart/quote";
import type { ValidateResponse } from "@/cart/types";

test("cartLines combines quoted shipment items and known-offer issues using issue quantities", () => {
  const quote: ValidateResponse = {
    valid: false,
    shipments: [
      {
        vendorId: "v-nord",
        vendorName: "Nordic Gear",
        warehouseId: "w",
        items: [
          {
            offerId: "o-mug",
            productId: "p-mug",
            variantId: "v-white",
            productName: "Mug",
            variantName: "White",
            quantity: 2,
            unitPrice: 1200,
            lineTotal: 2400,
            maxQuantity: 9999,
          },
        ],
        itemsSubtotal: 2400,
        shippingCost: 490,
        freeShippingMissing: 12600,
        packageTax: 0,
        deliveryDays: { min: 2, max: 4 },
      },
    ],
    issues: [
      {
        code: "OUT_OF_STOCK",
        message:
          "Insufficient stock for offer o-gone: requested 3, available NO",
        offerId: "o-gone",
        productId: "p-gone",
        productName: "Rain Jacket",
        variantName: "Navy / L",
        vendorName: "Acme Outdoor",
        quantity: 3,
        maxQuantity: 0,
      },
      {
        code: "OFFER_NOT_FOUND",
        message: "Offer o-missing not found",
        offerId: "o-missing",
        quantity: 1,
      },
    ],
    totals: { items: 2400, shipping: 490, discount: 0, grand: 2890 },
    deliveryDays: { min: 2, max: 4 },
    packageCount: 1,
  };

  expect(cartLines(quote)).toEqual([
    {
      offerId: "o-mug",
      productId: "p-mug",
      productName: "Mug",
      variantName: "White",
      vendorName: "Nordic Gear",
      quantity: 2,
      maxQuantity: 9999,
    },
    {
      offerId: "o-gone",
      productId: "p-gone",
      productName: "Rain Jacket",
      variantName: "Navy / L",
      vendorName: "Acme Outdoor",
      quantity: 3,
      maxQuantity: 0,
      issue: "Insufficient stock for offer o-gone: requested 3, available NO",
    },
  ]);
});
