import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/api/root";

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
