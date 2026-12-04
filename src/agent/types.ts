/** Types shared by the agent: catalog products, options, cart and tool replies. */

import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/api/root";

export const allTools = [
  "searchProducts",
  "addToCart",
  "addPreviousProduct",
  "removeFromCart",
  "setCartQuantity",
  "clearCart",
] as const;
export type ToolName = (typeof allTools)[number];

/** The search arguments that the corrections read and change. */
export interface SearchArgs {
  query: string;
  minPriceEur?: number | null;
  maxPriceEur?: number | null;
  gender?: string | null;
  genderWords?: string | null;
  size?: string | null;
}
export type NumberArgs = { number: number; quantity?: number | null };

export type CatalogProduct =
  inferRouterOutputs<AppRouter>["products"]["list"][number];
export type CatalogVariant = CatalogProduct["variants"][number];
export type CatalogOffer = CatalogVariant["offers"][number];

export interface SearchFilters {
  minPriceEur?: number | null;
  maxPriceEur?: number | null;
  gender?: "male" | "female" | "unisex" | null;
  /** As the catalog names it: "M", "XL", "43". */
  size?: string | null;
}

export interface ProductOption {
  number: number;
  productId: string;
  offerId: string;
  name: string;
  variantName: string;
  price: number;
}

export interface CartLine {
  offerId: string;
  name: string;
  variantName: string;
  price: number;
  quantity: number;
}

export interface CartControls {
  lines: () => CartLine[];
  add: (line: CartLine) => void;
  remove: (offerId: string) => void;
  setQuantity: (offerId: string, quantity: number) => void;
  clear: () => void;
}

/** What every tool returns: the reply to show and, for a search, the cards. */
export interface ToolReply {
  text: string;
  /** The input after the values stated in the message replaced the model's. */
  input: object;
  options?: ProductOption[];
}
