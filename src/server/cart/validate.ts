import type { z } from "zod";
import { maxQuantity } from "@/cart/stock";
import type { cartInput } from "./input";
import type {
  offers,
  products,
  variants,
  vendors,
  vouchers,
  warehouses,
} from "@/server/db/schema";

export interface CartOffer {
  offer: typeof offers.$inferSelect;
  productId: typeof products.$inferSelect.id;
  variantId: typeof variants.$inferSelect.id;
  productName: typeof products.$inferSelect.name;
  variantName: typeof variants.$inferSelect.name;
  categoryId: typeof products.$inferSelect.categoryId;
  packageTax: typeof warehouses.$inferSelect.packageTax;
  vendorName: typeof vendors.$inferSelect.name;
}

type Voucher = typeof vouchers.$inferSelect;
type ValidateRequest = z.infer<typeof cartInput>;

type CartIssueCode =
  | "OFFER_NOT_FOUND"
  | "INVALID_QUANTITY"
  | "OUT_OF_STOCK"
  | "VOUCHER_NOT_FOUND"
  | "VOUCHER_EXPIRED"
  | "VOUCHER_MIN_ORDER_NOT_MET";

interface CartIssue {
  code: CartIssueCode;
  message: string;
  offerId?: string;
  /** For a known offer that cannot be quoted: what it is and how many fit. */
  productId?: string;
  productName?: string;
  variantName?: string;
  vendorName?: string;
  quantity?: number;
  maxQuantity?: number;
}

interface ShipmentItem {
  offerId: string;
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** The most the cart may hold of this offer at its stock level. */
  maxQuantity: number;
}

interface Shipment {
  vendorId: string;
  vendorName: string;
  warehouseId: string;
  items: ShipmentItem[];
  itemsSubtotal: number;
  shippingCost: number;
  /**
   * Euro cents missing to the lowest free-shipping threshold; 0 when shipping
   * is free, null when no offer has a threshold and shipping costs money.
   */
  freeShippingMissing: number | null;
  /** flat per-shipment tax for this shipment's warehouse (e.g. €3 Paketsteuer) */
  packageTax: number;
  deliveryDays: { min: number; max: number };
}

interface Totals {
  items: number;
  /** sum over shipments of (shippingCost + packageTax) */
  shipping: number;
  discount: number;
  grand: number;
}

interface ValidateResponse {
  valid: boolean;
  issues: CartIssue[];
  shipments: Shipment[];
  totals: Totals;
  deliveryDays: { min: number; max: number } | null;
  packageCount: number;
}

function offerInfo(entry: CartOffer) {
  return {
    productId: entry.productId,
    productName: entry.productName,
    variantName: entry.variantName,
    vendorName: entry.vendorName,
    maxQuantity: maxQuantity(entry.offer.stock),
  };
}

export function validateCart(
  request: ValidateRequest,
  offers: CartOffer[],
  voucher: Voucher | undefined,
  now: Date,
): ValidateResponse {
  const issues: CartIssue[] = [];
  const validItems: { entry: CartOffer; item: ShipmentItem }[] = [];
  const offerMap = new Map(
    offers.map((entry) => [entry.offer.id.toLowerCase(), entry]),
  );
  const merged = new Map<
    string,
    { offerId: string; quantity: number; entry: CartOffer }
  >();

  for (const item of request.items) {
    const key = item.offerId.toLowerCase();
    const entry = offerMap.get(key);

    if (!entry) {
      issues.push({
        code: "OFFER_NOT_FOUND",
        message: `Offer ${item.offerId} not found`,
        offerId: item.offerId,
        quantity: item.quantity,
      });
      continue;
    }

    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      issues.push({
        code: "INVALID_QUANTITY",
        message: `Invalid quantity ${item.quantity} for offer ${item.offerId}`,
        offerId: item.offerId,
        quantity: item.quantity,
        ...offerInfo(entry),
      });
      continue;
    }

    const existing = merged.get(key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      merged.set(key, {
        offerId: item.offerId,
        quantity: item.quantity,
        entry,
      });
    }
  }

  for (const { offerId, quantity, entry } of merged.values()) {
    if (quantity > maxQuantity(entry.offer.stock)) {
      issues.push({
        code: "OUT_OF_STOCK",
        message: `Insufficient stock for offer ${offerId}: requested ${quantity}, available ${entry.offer.stock}`,
        offerId,
        quantity,
        ...offerInfo(entry),
      });
      continue;
    }

    validItems.push({
      entry,
      item: {
        offerId,
        productId: entry.productId,
        variantId: entry.variantId,
        productName: entry.productName,
        variantName: entry.variantName,
        quantity,
        unitPrice: entry.offer.price,
        lineTotal: entry.offer.price * quantity,
        maxQuantity: maxQuantity(entry.offer.stock),
      },
    });
  }

  const shipmentMap = new Map<string, Shipment>();
  for (const { item, entry } of validItems) {
    const key = `${entry.offer.vendorId}-${entry.offer.warehouseId}`;

    let shipment = shipmentMap.get(key);
    if (!shipment) {
      shipment = {
        vendorId: entry.offer.vendorId,
        vendorName: entry.vendorName,
        warehouseId: entry.offer.warehouseId,
        items: [],
        itemsSubtotal: 0,
        shippingCost: 0,
        freeShippingMissing: 0,
        packageTax: entry.packageTax ?? 0,
        deliveryDays: { min: 0, max: 0 },
      };
      shipmentMap.set(key, shipment);
    }
    shipment.items.push(item);
    shipment.itemsSubtotal += item.lineTotal;
  }

  for (const shipment of shipmentMap.values()) {
    let rawShippingCost = 0;
    let maxMin = 0;
    let maxMax = 0;
    let hasFreeShipping = false;
    let lowestThreshold: number | null = null;

    for (const item of shipment.items) {
      const { offer } = offerMap.get(item.offerId.toLowerCase())!;
      rawShippingCost += offer.shippingCost * item.quantity;
      maxMin = Math.max(maxMin, offer.deliveryDaysMin);
      maxMax = Math.max(maxMax, offer.deliveryDaysMax);
      if (offer.freeShippingThreshold !== null) {
        lowestThreshold = Math.min(
          lowestThreshold ?? offer.freeShippingThreshold,
          offer.freeShippingThreshold,
        );
        if (shipment.itemsSubtotal >= offer.freeShippingThreshold)
          hasFreeShipping = true;
      }
    }

    shipment.shippingCost = hasFreeShipping ? 0 : rawShippingCost;
    shipment.freeShippingMissing =
      shipment.shippingCost === 0
        ? 0
        : lowestThreshold === null
          ? null
          : lowestThreshold - shipment.itemsSubtotal;
    shipment.deliveryDays = { min: maxMin, max: maxMax };
  }

  const shipments = Array.from(shipmentMap.values());

  const deliveryDays =
    shipments.length > 0
      ? {
          min: Math.max(...shipments.map((s) => s.deliveryDays.min)),
          max: Math.max(...shipments.map((s) => s.deliveryDays.max)),
        }
      : null;

  const itemsTotal = validItems.reduce(
    (sum, { item }) => sum + item.lineTotal,
    0,
  );
  let discount = 0;

  if (request.voucherCode) {
    if (!voucher) {
      issues.push({
        code: "VOUCHER_NOT_FOUND",
        message: `Voucher ${request.voucherCode} not found`,
      });
    } else if (voucher.validUntil && new Date(voucher.validUntil) < now) {
      issues.push({
        code: "VOUCHER_EXPIRED",
        message: `Voucher ${request.voucherCode} expired on ${voucher.validUntil}`,
      });
    } else if (
      voucher.minOrderValue !== null &&
      itemsTotal < voucher.minOrderValue
    ) {
      issues.push({
        code: "VOUCHER_MIN_ORDER_NOT_MET",
        message: `Minimum order value of ${voucher.minOrderValue}c not met (subtotal: ${itemsTotal}c)`,
      });
    } else {
      const eligibleSubtotal = voucher.categoryId
        ? validItems.reduce(
            (sum, { item, entry }) =>
              sum +
              (entry.categoryId === voucher.categoryId ? item.lineTotal : 0),
            0,
          )
        : itemsTotal;
      const amount =
        voucher.type === "percent"
          ? Math.round(eligibleSubtotal * (voucher.value / 100))
          : voucher.value;
      discount = Math.min(amount, eligibleSubtotal);
    }
  }

  const shippingTotal = shipments.reduce(
    (sum, s) => sum + s.shippingCost + s.packageTax,
    0,
  );
  const grand = itemsTotal + shippingTotal - discount;

  return {
    valid: issues.length === 0,
    issues,
    shipments,
    totals: { items: itemsTotal, shipping: shippingTotal, discount, grand },
    deliveryDays,
    packageCount: shipments.length,
  };
}
