/** Catalog types shared by the shopping agent. */

import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/api/root";

export type CatalogCategory =
  inferRouterOutputs<AppRouter>["categories"]["list"][number];
export type CatalogProduct =
  inferRouterOutputs<AppRouter>["products"]["list"][number];
export type CatalogVariant = CatalogProduct["variants"][number];
export type CatalogOffer = CatalogVariant["offers"][number];
