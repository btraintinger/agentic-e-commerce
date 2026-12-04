import type { QueryClient } from "@tanstack/react-query";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { tool } from "ai";
import { z } from "zod";
import type { AppRouter } from "@/server/api/root";
import { searchProducts } from "./product-search";
import { replies } from "./replies";
import { lastUserText } from "./history";
import { findShownByName, shownFor, type PastSearch } from "./search-reference";
import {
  statedQuantity,
  withQuotedGender,
  withStatedNumbers,
  withStatedPrices,
  withStatedSize,
} from "./stated-values";
import type { CartControls, CartLine, ProductOption, ToolReply } from "./types";

export interface ShopSession {
  trpc: TRPCOptionsProxy<AppRouter>;
  queryClient: QueryClient;
  cart: CartControls;
  /** The latest list, which option numbers refer to by default. */
  shown: ProductOption[];
  /** Every search of this chat that found something, oldest first. */
  searches: PastSearch[];
}

const position = z.int().min(1);
const quantity = z.int().min(1);
// Small models send null for a missing value.
const price = z.number().min(0).nullish();

export function addOption(
  cart: CartControls,
  option: ProductOption,
  count = 1,
): string {
  const { offerId, name, variantName, price: unitPrice } = option;
  cart.add({ offerId, name, variantName, price: unitPrice, quantity: count });
  return replies.added(option, count);
}

function withCartLine(
  cart: CartControls,
  input: { number: number },
  act: (line: CartLine) => string,
): ToolReply {
  const lines = cart.lines();
  if (lines.length === 0) return { text: replies.cartEmpty, input };
  const line = lines[input.number - 1];
  return {
    text: line ? act(line) : replies.noSuchLine(lines.length),
    input,
  };
}

const toModelText = (output: ToolReply) => ({
  type: "text" as const,
  value: output.text,
});

export function createShopTools(session: ShopSession) {
  const { cart } = session;
  return {
    searchProducts: tool({
      description: "Find products in the shop.",
      inputSchema: z.object({
        query: z
          .string()
          .trim()
          .min(1)
          .describe("product name only, without price or gender"),
        minPriceEur: price,
        maxPriceEur: price,
        gender: z
          .enum(["male", "female", "unisex"])
          .nullish()
          .describe("only if the user says it"),
        genderWords: z
          .string()
          .nullish()
          .describe('the user\'s exact words that state the gender, e.g. "for men"'),
        size: z.string().trim().min(1).nullish().describe("e.g. M or 43"),
      }),
      execute: async (modelInput, { messages }): Promise<ToolReply> => {
        const message = lastUserText(messages);
        const input = withStatedSize(
          withQuotedGender(withStatedPrices(modelInput, message), message),
          message,
        );
        const { query, ...filters } = input;
        const options = await searchProducts(
          session.trpc,
          session.queryClient,
          query,
          filters,
        );
        session.shown = options;
        if (options.length > 0) session.searches.push({ query, options });
        return options.length === 0
          ? { text: replies.noResults(query), input }
          : { text: replies.found(options.length, query), input, options };
      },
      toModelOutput: ({ output }) => toModelText(output),
    }),
    addToCart: tool({
      description: "Put a shown option into the cart.",
      inputSchema: z.object({
        number: position.describe("number of the shown option"),
        quantity: quantity.nullish(),
      }),
      execute: (modelInput, { messages }): ToolReply => {
        const input = withStatedNumbers(modelInput, lastUserText(messages));
        const shown = shownFor(session, lastUserText(messages));
        if (shown.length === 0) return { text: replies.searchFirst, input };
        const option = shown[input.number - 1];
        return {
          text: option
            ? addOption(cart, option, input.quantity ?? 1)
            : replies.noSuchOption(shown.length),
          input,
        };
      },
      toModelOutput: ({ output }) => toModelText(output),
    }),
    addPreviousProduct: tool({
      description: "Put a product from earlier results into the cart by name.",
      inputSchema: z.object({
        name: z.string().trim().min(1).describe("product name"),
        quantity: quantity.nullish(),
      }),
      execute: (modelInput, { messages }): ToolReply => {
        const message = lastUserText(messages);
        const input = {
          ...modelInput,
          quantity: statedQuantity(message) ?? modelInput.quantity,
        };
        const option = findShownByName(session.searches, message, input.name);
        return {
          text: option
            ? addOption(cart, option, input.quantity ?? 1)
            : replies.notShownBefore,
          input,
        };
      },
      toModelOutput: ({ output }) => toModelText(output),
    }),
    removeFromCart: tool({
      description: "Remove an item from the cart.",
      inputSchema: z.object({
        number: position.describe("position in the cart"),
      }),
      execute: (modelInput, { messages }) => {
        const { number } = withStatedNumbers(
          modelInput,
          lastUserText(messages),
        );
        return withCartLine(cart, { number }, (line) => {
          cart.remove(line.offerId);
          return replies.removed(line);
        });
      },
      toModelOutput: ({ output }) => toModelText(output),
    }),
    setCartQuantity: tool({
      description: "Change the quantity of an item in the cart.",
      inputSchema: z.object({
        number: position.describe("position in the cart"),
        quantity,
      }),
      execute: (modelInput, { messages }) => {
        const input = withStatedNumbers(modelInput, lastUserText(messages));
        return withCartLine(cart, input, (line) => {
          cart.setQuantity(line.offerId, input.quantity);
          return replies.quantitySet(line, input.quantity);
        });
      },
      toModelOutput: ({ output }) => toModelText(output),
    }),
    clearCart: tool({
      description: "Remove everything from the cart.",
      inputSchema: z.object({}),
      execute: (): ToolReply => {
        cart.clear();
        return { text: replies.cleared, input: {} };
      },
      toModelOutput: ({ output }) => toModelText(output),
    }),
  };
}
