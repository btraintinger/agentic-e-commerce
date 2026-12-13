import type { QueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { embedCatalogText } from "@/catalog/embed-text";
import { embeddingProfile } from "@/catalog/embedding-profile";
import type { Numbers } from "@/catalog/numbers";
import type { CatalogProduct } from "@/catalog/types";
import type { AppRouter } from "@/server/api/root";
import { productView, type ShopError } from "../views";
import { hasOfferWithin, toCents, withinRange } from "./resolve";
import type { SearchInput, SearchOutput } from "./types";

const maxProducts = 5;
/**
 * How much farther than the best match a product may be. Measured with
 * multilingual-e5-small: related products lie within about 0.02 of the best,
 * unrelated ones from about 0.03 on ("t-shirt": shirts 0.155–0.171, beanie
 * 0.186).
 */
const maxGap = 0.025;

interface SearchDeps {
  trpc: TRPCOptionsProxy<AppRouter>;
  queryClient: QueryClient;
  numbers: Numbers;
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

function priceLimits({
  minPriceEur,
  maxPriceEur,
}: SearchInput): { min?: number; max?: number } | ShopError {
  const min = toCents(minPriceEur);
  const max = toCents(maxPriceEur);
  if (
    [min, max].some(
      (cents) => cents !== undefined && !Number.isSafeInteger(cents),
    )
  )
    return { error: "The price limits are not valid amounts." };
  if (min !== undefined && max !== undefined && min > max)
    return {
      error: `The lowest price ${minPriceEur} is higher than the highest price ${maxPriceEur}.`,
    };
  return { min, max };
}

export async function searchProducts(
  { trpc, queryClient, numbers }: SearchDeps,
  input: SearchInput,
): Promise<SearchOutput> {
  const limits = priceLimits(input);
  if ("error" in limits) return limits;
  const { min, max } = limits;
  const { query } = input;

  const semantic = await semanticInput(query);
  let products: CatalogProduct[];
  try {
    products = await queryClient.fetchQuery(
      trpc.products.list.queryOptions({
        q: query,
        minPrice: min,
        maxPrice: max,
        limit: maxProducts,
        ...semantic,
      }),
    );
  } catch (error) {
    if (error instanceof TRPCClientError)
      return { error: `The search failed: ${error.message}` };
    throw error;
  }

  const range = { min, max };
  const found = products
    .filter((product) => hasOfferWithin(product, min, max))
    .slice(0, maxProducts)
    .map((product) =>
      productView(
        numbers.assign(product.id, product, range),
        withinRange(product, range),
      ),
    );
  return found.length === 0
    ? { products: [], message: `No product found for "${query}".` }
    : { products: found };
}
