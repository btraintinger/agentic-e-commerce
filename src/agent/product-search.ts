/** Searches the catalog for the agent, semantically when the embedding model works. */

import type { QueryClient } from "@tanstack/react-query";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { embedCatalogText } from "@/catalog/embed-text";
import { embeddingProfile } from "@/catalog/embedding-profile";
import type { AppRouter } from "@/server/api/root";
import { toCents, toOptions } from "./product-options";
import type { ProductOption, SearchFilters } from "./types";

// More than the cards shown, because toOptions still drops products.
const candidateLimit = 20;
/**
 * How much farther than the best match a product may be. Measured with
 * multilingual-e5-small: related products lie within about 0.02 of the best,
 * unrelated ones from about 0.03 on ("t-shirt": shirts 0.155–0.171, beanie
 * 0.186).
 */
const maxGap = 0.025;

export async function searchProducts(
  trpc: TRPCOptionsProxy<AppRouter>,
  queryClient: QueryClient,
  query: string,
  filters: SearchFilters,
): Promise<ProductOption[]> {
  const products = await queryClient.fetchQuery(
    trpc.products.list.queryOptions({
      q: query,
      minPrice: toCents(filters.minPriceEur),
      maxPrice: toCents(filters.maxPriceEur),
      limit: candidateLimit,
      ...(await semanticInput(query)),
    }),
  );
  return toOptions(products, filters);
}

/** Without the embedding model the backend falls back to a text search. */
async function semanticInput(query: string) {
  try {
    const embedding = await embedCatalogText("query", query);
    return { semantic: { profile: embeddingProfile.id, embedding, maxGap } };
  } catch (error) {
    console.error(error);
    return {};
  }
}
