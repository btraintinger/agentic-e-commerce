import type { QueryClient } from "@tanstack/react-query";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { vi, type Mock } from "vitest";
import type { CatalogCategory, CatalogProduct } from "@/catalog/types";
import type { AppRouter } from "@/server/api/root";
import { validateCart, type CartOffer } from "@/server/cart/validate";
import { categories as defaultCategories, vendors } from "./shop-fixtures";
import { createTestTRPCOptions } from "./trpc-client";

type Key = [string[], { input?: Record<string, unknown> }?];

/** The offers of the products as the server holds them, by offer id. */
function serverOffers(products: CatalogProduct[]) {
  const entries = new Map<string, CartOffer>();
  for (const product of products)
    for (const variant of product.variants)
      for (const { deliveryDays, vendorName, ...offer } of variant.offers)
        entries.set(offer.id, {
          offer: {
            ...offer,
            variantId: variant.id,
            freeShippingThreshold: offer.freeShippingThreshold ?? null,
            deliveryDaysMin: deliveryDays.min,
            deliveryDaysMax: deliveryDays.max,
          },
          productId: product.id,
          productName: product.name,
          categoryId: product.categoryId,
          variantId: variant.id,
          variantName: variant.name,
          packageTax: 0,
          vendorName,
        });
  return entries;
}

/** tRPC options whose categories.list, products.list, and vendors.list answer from memory. */
export function fakeCatalog(
  products: CatalogProduct[],
  initialCategories: CatalogCategory[] = defaultCategories,
): {
  trpc: TRPCOptionsProxy<AppRouter>;
  queryClient: QueryClient;
  /** Changes what the next searches find. */
  answer: (next: CatalogProduct[]) => void;
  /** Changes what the next category lists return. */
  answerCategories: (next: CatalogCategory[]) => void;
  searches: () => Record<string, unknown>[];
  /**
   * cart.validate: the real validation over the offers of the products seen so
   * far; override with mockResolvedValue or mockRejectedValue.
   */
  validate: Mock<(input: unknown) => Promise<unknown>>;
  vendorCalls: () => number;
  categoryCalls: () => number;
} {
  const { trpc: realTrpc, queryClient } = createTestTRPCOptions();
  const known = serverOffers(products);
  const validate = vi.fn<(input: unknown) => Promise<unknown>>((input) =>
    Promise.resolve(
      validateCart(
        input as Parameters<typeof validateCart>[0],
        [...known.values()],
        undefined,
        new Date("2026-11-20T12:00:00Z"),
      ),
    ),
  );
  // cart.validate needs a database, so the tests answer it themselves.
  const trpc = new Proxy(realTrpc, {
    get: (target, key, receiver) =>
      key === "cart"
        ? { validate: { mutationOptions: () => ({ mutationFn: validate }) } }
        : (Reflect.get(target, key, receiver) as unknown),
  });
  let current = products;
  let currentCategories = initialCategories;
  const searches: Record<string, unknown>[] = [];
  let vendorCalls = 0;
  let categoryCalls = 0;
  const originalFetchQuery = queryClient.fetchQuery.bind(queryClient);
  vi.spyOn(queryClient, "fetchQuery").mockImplementation((options) => {
    if (
      Array.isArray(options.queryKey) &&
      options.queryKey[0] === "cart" &&
      options.queryKey[1] === "quote"
    ) {
      return originalFetchQuery(options);
    }
    const [path = [], { input = {} } = {}] = options.queryKey as unknown as Key;
    if (path.join(".") === "vendors.list") {
      vendorCalls += 1;
      return Promise.resolve(vendors);
    }
    if (path.join(".") === "categories.list") {
      categoryCalls += 1;
      return Promise.resolve(currentCategories);
    }
    searches.push(input);
    return Promise.resolve(current);
  });
  return {
    trpc,
    queryClient,
    answer: (next) => {
      current = next;
      for (const [id, entry] of serverOffers(next)) known.set(id, entry);
    },
    answerCategories: (next) => {
      currentCategories = next;
    },
    searches: () => searches,
    validate,
    vendorCalls: () => vendorCalls,
    categoryCalls: () => categoryCalls,
  };
}
