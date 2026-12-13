/** Shared cart types derived from the cart.validate tRPC contract. */

import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/api/root";

export type ValidateResponse =
  inferRouterOutputs<AppRouter>["cart"]["validate"];

/** What the cart keeps of an item; the server quotes the rest. */
export interface CartItem {
  offerId: string;
  quantity: number;
}

export type QuotedItem = ValidateResponse["shipments"][number]["items"][number];

export type CartIssue = ValidateResponse["issues"][number];

/** One item currently in the cart, from either a shipment or a known-offer issue. */
export interface CartLine {
  offerId: string;
  productId: string;
  productName: string;
  variantName: string;
  vendorName: string;
  quantity: number;
  maxQuantity: number;
  issue?: string;
}

export interface CartControls {
  items: () => CartItem[];
  /** Adds the quantity to the item of the offer, or adds the item. */
  add: (offerId: string, quantity: number) => void;
  remove: (offerId: string) => void;
  /** Sets the quantity of an offer, inserting it if absent and removing it below 1. */
  setQuantity: (offerId: string, quantity: number) => void;
  clear: () => void;
}
