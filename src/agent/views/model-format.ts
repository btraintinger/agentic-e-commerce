/** Compact formatted tool outputs and cart context for the language model. */

import { formatCents, formatDays, plural, shippingLabel } from "@/lib/format";
import { sharedAttributes } from "./attributes";
import { comparisonOf, type ProductSummary } from "./compare";
import type {
  CartChangeView,
  CartView,
  OfferView,
  ProductView,
  ShopError,
} from "./types";

type Json = string | number | boolean | Json[] | { [key: string]: Json };

/** Lower case words, so "M navy" and "Navy / M" have the same words. */
export const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}.]+/u)
    .filter(Boolean);

/** Whether every word of the attribute value is already in the variant name. */
const repeatsName = (name: string, value: unknown) =>
  typeof value !== "boolean" &&
  words(String(value)).every((word) => words(name).includes(word));

const STOCK_TEXT: Record<OfferView["stock"], string | undefined> = {
  NO: "out of stock",
  LITTLE: "few left",
  ALOT: undefined,
};

const offerText = (offer: OfferView) =>
  [
    `${offer.vendor} ${formatCents(offer.price)}`,
    offer.shippingCost === 0
      ? undefined
      : `shipping ${formatCents(offer.shippingCost)}${offer.freeShippingThreshold != null ? ` (free from ${formatCents(offer.freeShippingThreshold)})` : ""}`,
    formatDays(offer.deliveryDays.min, offer.deliveryDays.max),
    STOCK_TEXT[offer.stock],
  ]
    .filter(Boolean)
    .join(", ");

/**
 * What the model keeps in the chat history for a search: the same products
 * without tags, without variant attributes that repeat the variant name, with
 * each offer as one short text, and with identical offers once. The chat shows
 * the full result; the context of a small model must hold many of these.
 */
export function modelProductView(product: ProductView): Json {
  const variants = product.variants.map((variant) => ({
    name: variant.name,
    attributes: Object.fromEntries(
      Object.entries(variant.attributes).filter(
        ([, value]) => !repeatsName(variant.name, value),
      ),
    ),
    // One short text per offer; identical offers appear once.
    offers: [...new Set(variant.offers.map(offerText))],
  }));
  // What every variant has in common is said once for the product.
  const shared = sharedAttributes({
    attributes: product.attributes,
    variants,
  });
  const attributes = {
    ...shared,
    ...product.attributes,
  };
  return {
    product: product.product,
    name: product.name,
    ...(product.brand ? { brand: product.brand } : {}),
    description: product.description,
    ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
    variants: mergeVariants(
      variants.map((variant) => ({
        ...variant,
        attributes: Object.fromEntries(
          Object.entries(variant.attributes).filter(
            ([key]) => !(key in shared),
          ),
        ),
      })),
    ),
  };
}

/** Variants with the same attributes and offers become one entry with all their names. */
function mergeVariants(
  variants: { name: string; attributes: object; offers: string[] }[],
): Json[] {
  const groups = new Map<string, typeof variants>();
  for (const variant of variants) {
    const { name, ...rest } = variant;
    void name;
    const key = JSON.stringify(rest);
    groups.set(key, [...(groups.get(key) ?? []), variant]);
  }
  return [...groups.values()].map(([first, ...others]) => {
    if (!first) return {};
    const { name, attributes, offers } = first;
    return {
      ...(others.length > 0
        ? { names: [name, ...others.map((other) => other.name)] }
        : { name }),
      ...(Object.keys(attributes).length > 0
        ? { attributes: attributes as Json }
        : {}),
      offers,
    };
  });
}

/** The search result as the model reads it. */
export function modelSearchOutput(
  output: { products: ProductView[]; message?: string } | ShopError,
): { type: "json"; value: Json } {
  if ("error" in output)
    return { type: "json", value: { error: output.error } };
  const value = {
    products: output.products.map(modelProductView),
    ...(output.message ? { message: output.message } : {}),
  };
  return { type: "json", value };
}

const stockText = ({ stock, variants, variantsInStock }: ProductSummary) =>
  stock === "NO"
    ? "out of stock"
    : `${variantsInStock} of ${plural(variants, "variant")} in stock${stock === "LITTLE" ? ", few left" : ""}`;

const winnerText = (numbers: number[]) =>
  numbers.length === 1
    ? `#${numbers[0]}`
    : `tie: ${numbers.map((number) => `#${number}`).join(", ")}`;

/** Tells the model what the user already sees; read with the result, not in the system prompt. */
const compareNote =
  "The user already sees this as a card: do not repeat, list or tabulate it. Answer in one short sentence. cheapestProduct and fastestProduct compare each product's cheapest offer.";

/**
 * The products compared, as short as the model needs to say how they differ.
 * Price, shipping and delivery are one offer, so they cannot be mixed up.
 */
export function modelCompareOutput(
  output: { products: ProductView[] } | ShopError,
): { type: "json"; value: Json } {
  if ("error" in output)
    return { type: "json", value: { error: output.error } };
  const { products, shared, differing, cheapest, fastest } = comparisonOf(
    output.products,
  );
  const compared = output.products.map((view, index) => {
    const summary = products[index];
    const offer = summary?.offer;
    const attributes = Object.fromEntries(
      differing.flatMap(({ key, values }) => {
        const value = values[index];
        return value === undefined ? [] : [[key, value]];
      }),
    );
    return {
      product: view.product,
      name: view.name,
      ...(view.brand ? { brand: view.brand } : {}),
      ...(offer
        ? {
            cheapestOffer: {
              vendor: offer.vendor,
              price: formatCents(offer.price),
              shipping: shippingLabel(offer),
              delivery: formatDays(
                offer.deliveryDays.min,
                offer.deliveryDays.max,
              ),
            },
          }
        : {}),
      ...(summary ? { stock: stockText(summary) } : {}),
      ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
    };
  });
  return {
    type: "json",
    value: {
      compared,
      ...(shared.length > 0 ? { shared: Object.fromEntries(shared) } : {}),
      ...(cheapest.length > 0 ? { cheapestProduct: winnerText(cheapest) } : {}),
      ...(fastest.length > 0 ? { fastestProduct: winnerText(fastest) } : {}),
      note: compareNote,
    },
  };
}

const shipmentText = (shipment: CartView["shipments"][number]) =>
  [
    `${shipment.vendor}: shipping ${shipment.shippingCost === 0 ? "free" : formatCents(shipment.shippingCost)}${shipment.freeShippingMissing ? ` (free in ${formatCents(shipment.freeShippingMissing)})` : ""}`,
    shipment.packageTax
      ? `package tax ${formatCents(shipment.packageTax)}`
      : undefined,
    formatDays(shipment.deliveryDays.min, shipment.deliveryDays.max),
  ]
    .filter(Boolean)
    .join(", ");

/** The compact cart view the model keeps in its history for every cart tool. */
export function modelCartOutput(
  output: CartView | CartChangeView | ShopError,
): { type: "json"; value: Json } {
  if ("error" in output)
    return { type: "json", value: { error: output.error } };
  const cart = output.shipments.flatMap((shipment) =>
    shipment.items.map(
      (item) =>
        `#${item.product} ${item.name} (${item.variant}, ${shipment.vendor}) ×${item.quantity} = ${formatCents(item.total)}`,
    ),
  );
  const shipments = output.shipments.map(shipmentText);
  const totals =
    cart.length > 0
      ? `items ${formatCents(output.totals.items)}, shipping+tax ${formatCents(output.totals.shippingAndPackageTax)}, grand ${formatCents(output.totals.grand)}`
      : undefined;
  const delivery = output.deliveryDays
    ? `${formatDays(output.deliveryDays.min, output.deliveryDays.max)} (${plural(output.packageCount, "package")})`
    : undefined;
  return {
    type: "json",
    value: {
      ...("action" in output ? { action: output.action } : {}),
      cart,
      ...(shipments.length > 0 ? { shipments } : {}),
      ...(totals ? { totals } : {}),
      ...(delivery ? { delivery } : {}),
      ...(output.issues.length > 0 ? { issues: output.issues } : {}),
    },
  };
}

/** Compact live cart block injected into the system instructions before each turn. */
export function formatCartContext(view: CartView): string {
  const lines = view.shipments.flatMap((shipment) =>
    shipment.items.map(
      (item) =>
        `- #${item.product} ${item.name} (${item.variant}, ${shipment.vendor}) ×${item.quantity}`,
    ),
  );
  const issues = view.issues.map((issue) => `- Issue: ${issue}`);
  if (lines.length === 0 && issues.length === 0) return "Current cart: empty.";
  return ["Current cart:", ...lines, ...issues].join("\n");
}
