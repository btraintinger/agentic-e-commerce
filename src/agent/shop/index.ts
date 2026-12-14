/** The shop actions of a chat. The tools of the model and the buttons of the UI call these. */

import { type QueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import {
  cartLines,
  cartQuoteKey,
  cartQuoteOptions,
  emptyQuote,
} from "@/cart/quote";
import { maxQuantity } from "@/cart/stock";
import type {
  CartControls,
  CartItem,
  CartLine,
  ValidateResponse,
} from "@/cart/types";
import {
  createNumbers,
  type NumberedProduct,
  type Numbers,
} from "@/catalog/numbers";
import type { AppRouter } from "@/server/api/root";
import {
  cartView,
  categoryView,
  formatCartContext,
  productView,
  type ProductView,
  type ShopError,
} from "../views";
import {
  ambiguousLinesError,
  compareCountError,
  compareWithoutDataError,
  duplicateProductsError,
  stockError,
  unknownProduct,
} from "./errors";
import { linesOf, pickOfferForAdd } from "./match";
import { withinRange } from "./resolve";
import { searchProducts } from "./search";
import type {
  AddToCartInput,
  CartChangeResult,
  CartResult,
  CategoriesOutput,
  CompareInput,
  CompareOutput,
  RemoveFromCartInput,
  SearchInput,
  SearchOutput,
} from "./types";

export type {
  AddToCartInput,
  CartChangeResult,
  CartResult,
  CategoriesOutput,
  CategoriesResult,
  CompareInput,
  CompareOutput,
  CompareResult,
  RemoveFromCartInput,
  SearchInput,
  SearchOutput,
  SearchResult,
} from "./types";

type ProductLookup = { number: number; entry: NumberedProduct };

export function createShop(
  trpc: TRPCOptionsProxy<AppRouter>,
  queryClient: QueryClient,
  cart: CartControls,
  numbers: Numbers = createNumbers(),
) {
  async function validateCartItems(
    items: CartItem[],
  ): Promise<ValidateResponse> {
    const validate = queryClient
      .getMutationCache()
      .build(queryClient, trpc.cart.validate.mutationOptions());
    return validate.execute({ items });
  }

  /** What cart.validate says about the cart now: prices, shipping, stock. */
  async function quote(): Promise<ValidateResponse> {
    const items = cart.items();
    if (items.length === 0) {
      queryClient.setQueryData(cartQuoteKey([]), emptyQuote);
      return emptyQuote;
    }
    const result = await validateCartItems(items);
    queryClient.setQueryData(cartQuoteKey(items), result);
    return result;
  }

  /** The quote, or the error the model can read. */
  async function quoted(): Promise<ValidateResponse | ShopError> {
    try {
      return await quote();
    } catch (error) {
      if (!(error instanceof TRPCClientError)) throw error;
      return { error: `The cart could not be calculated: ${error.message}` };
    }
  }

  async function view(): Promise<CartResult> {
    const response = await quoted();
    return "error" in response
      ? response
      : cartView(response, (id) => numbers.assign(id));
  }

  /** The cart after a change, described by `action`. */
  async function cartChange(action: string): Promise<CartChangeResult> {
    const next = await view();
    return "error" in next ? next : { action, ...next };
  }

  function lookup(number: number): ProductLookup | ShopError {
    const entry = numbers.lookup(number);
    return entry
      ? { number, entry }
      : unknownProduct(number, numbers.last(), cart.items().length > 0);
  }

  /** The product is only known from the cart (e.g. after a new chat): add onto its existing line. */
  async function addToCartLine(
    { number, entry }: ProductLookup,
    { variant, vendor }: AddToCartInput,
    quantity: number,
  ): Promise<CartChangeResult> {
    const current = await quoted();
    if ("error" in current) return current;
    const fits = linesOf(entry, variant, vendor, cartLines(current));
    if (fits.length === 0)
      return {
        error: `Product ${number} is not in the cart that way. Search for it again to choose another variant or vendor.`,
      };
    if (fits.length > 1) return ambiguousLinesError(fits);
    const [line] = fits;
    if (!line)
      return { error: `Product ${number} is not in the cart that way.` };
    if (line.maxQuantity === 0)
      return {
        error: `${line.productName} (${line.variantName}) is sold out.`,
      };
    const nextQty = line.quantity + quantity;
    if (nextQty > line.maxQuantity)
      return stockError(line.productName, line.variantName, line.maxQuantity);
    cart.setQuantity(line.offerId, nextQty);
    return cartChange(
      `Added ${quantity} × ${line.productName} (${line.variantName}, ${line.vendorName}).`,
    );
  }

  /** The product data of the search is known: pick the variant and offer from it. */
  async function addFromCatalog(
    product: NonNullable<NumberedProduct["product"]>,
    range: NumberedProduct["range"],
    { variant, vendor }: AddToCartInput,
    quantity: number,
  ): Promise<CartChangeResult> {
    const heldByOffer = new Map(
      cart
        .items()
        .map((item) => [item.offerId.toLowerCase(), item.quantity] as const),
    );
    const picked = pickOfferForAdd(
      product,
      range,
      variant,
      vendor,
      heldByOffer,
    );
    if ("error" in picked) return picked;

    const { variant: chosenVariant, offer } = picked;
    const max = maxQuantity(offer.stock);
    if (max === 0)
      return { error: `${product.name} (${chosenVariant.name}) is sold out.` };
    const nextQty = (heldByOffer.get(offer.id.toLowerCase()) ?? 0) + quantity;
    if (nextQty > max) return stockError(product.name, chosenVariant.name, max);

    cart.setQuantity(offer.id, nextQty);
    return cartChange(
      `Added ${quantity} × ${product.name} (${chosenVariant.name}, ${offer.vendorName}).`,
    );
  }

  async function removeAllLines(
    number: number,
    fits: CartLine[],
  ): Promise<CartChangeResult> {
    for (const line of fits) cart.setQuantity(line.offerId, 0);
    const name = fits[0]?.productName ?? `product #${number}`;
    return cartChange(`Removed all ${fits.length} lines of ${name}.`);
  }

  async function reduceLine(
    line: CartLine,
    quantity: number | null | undefined,
  ): Promise<CartChangeResult> {
    const nextQty =
      quantity == null ? 0 : Math.max(0, line.quantity - quantity);
    cart.setQuantity(line.offerId, nextQty);
    const label = `${line.productName} (${line.variantName}, ${line.vendorName})`;
    return cartChange(
      nextQty === 0 ? `Removed ${label}.` : `Reduced ${label} to ${nextQty}.`,
    );
  }

  return {
    async listCategories(): Promise<CategoriesOutput> {
      try {
        const categories = await queryClient.fetchQuery({
          ...trpc.categories.list.queryOptions(),
          staleTime: Number.POSITIVE_INFINITY,
        });
        return {
          categories: categories
            .map(categoryView)
            .sort((a, b) => a.name.localeCompare(b.name, "en")),
        };
      } catch (error) {
        if (error instanceof TRPCClientError)
          return {
            error: `The categories could not be loaded: ${error.message}`,
          };
        throw error;
      }
    },

    searchProducts(input: SearchInput): Promise<SearchOutput> {
      return searchProducts({ trpc, queryClient, numbers }, input);
    },

    /** The products as the search showed them (within its price range), for the chat to show side by side. */
    compareProducts({ products }: CompareInput): CompareOutput {
      if (products.length < 2 || products.length > 4)
        return compareCountError(products.length);
      const repeated = [
        ...new Set(products.filter((n, i) => products.indexOf(n) !== i)),
      ];
      if (repeated.length > 0) return duplicateProductsError(repeated);
      const views: ProductView[] = [];
      for (const number of products) {
        const found = lookup(number);
        if ("error" in found) return found;
        if (!found.entry.product) return compareWithoutDataError(number);
        views.push(
          productView(
            number,
            withinRange(found.entry.product, found.entry.range),
          ),
        );
      }
      return { products: views };
    },

    async addToCart(input: AddToCartInput): Promise<CartChangeResult> {
      const { quantity = 1 } = input;
      if (!Number.isInteger(quantity) || quantity < 1)
        return { error: "Quantity must be at least 1." };
      const found = lookup(input.product);
      if ("error" in found) return found;
      const { entry } = found;
      return entry.product
        ? addFromCatalog(entry.product, entry.range, input, quantity)
        : addToCartLine(found, input, quantity);
    },

    async removeFromCart({
      product,
      variant,
      vendor,
      quantity,
    }: RemoveFromCartInput): Promise<CartChangeResult> {
      if (quantity != null && (!Number.isInteger(quantity) || quantity < 1))
        return { error: "Quantity must be at least 1." };
      const found = lookup(product);
      if ("error" in found) return found;
      const { number, entry } = found;

      const current = await quoted();
      if ("error" in current) return current;
      const fits = linesOf(entry, variant, vendor, cartLines(current));
      if (fits.length === 0)
        return {
          error: `Product ${number}${entry.product ? ` (${entry.product.name})` : ""} has no such line in the cart.`,
        };

      if (fits.length > 1) {
        const unspecific =
          quantity == null && !variant?.trim() && !vendor?.trim();
        return unspecific
          ? removeAllLines(number, fits)
          : ambiguousLinesError(fits);
      }

      const [line] = fits;
      if (!line)
        return { error: `Product ${number} has no such line in the cart.` };
      return reduceLine(line, quantity);
    },

    clearCart(): CartChangeResult {
      const empty = cartView(emptyQuote, (id) => numbers.assign(id));
      if (cart.items().length === 0)
        return { action: "The cart is already empty.", ...empty };
      cart.clear();
      queryClient.setQueryData(cartQuoteKey([]), emptyQuote);
      return { action: "Cleared the cart.", ...empty };
    },

    /** The final price with shipping and package tax, the delivery time and any problems. */
    viewCart: view,

    quote,

    /** Direct UI action for ProductCard "Add": resolves offer locally with no network calls. */
    addOffer(offerId: string): { ok: true } | ShopError {
      const found = numbers.findOffer(offerId);
      if (!found)
        return { error: "Offer not found in current search results." };
      const { product, variant, offer } = found;
      const max = maxQuantity(offer.stock);
      if (max === 0)
        return { error: `${product.name} (${variant.name}) is sold out.` };
      const held =
        cart
          .items()
          .find((item) => item.offerId.toLowerCase() === offer.id.toLowerCase())
          ?.quantity ?? 0;
      if (held + 1 > max) return stockError(product.name, variant.name, max);
      cart.setQuantity(offer.id, held + 1);
      return { ok: true };
    },

    /** Live cart context injected into instructions before each model turn. */
    async cartSummary(): Promise<string | undefined> {
      const items = cart.items();
      if (items.length === 0) return "Current cart: empty.";
      try {
        const response = await queryClient.fetchQuery(
          cartQuoteOptions(items, ({ items: next }) => validateCartItems(next)),
        );
        return formatCartContext(
          cartView(response, (id) => numbers.assign(id)),
        );
      } catch (error) {
        if (error instanceof TRPCClientError) return undefined;
        throw error;
      }
    },

    /** The number of a product in this chat, if it has one. Assigns nothing. */
    numberOf: (productId: string): number | undefined =>
      numbers.find(productId),

    /** Forgets the product numbers; the cart stays. */
    reset: () => numbers.reset(),
  };
}

export type Shop = ReturnType<typeof createShop>;
