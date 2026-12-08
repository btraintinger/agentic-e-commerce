/** The shop tools the model can call, and the session state they share. */

import type { QueryClient } from "@tanstack/react-query";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { tool, type ModelMessage } from "ai";
import { z } from "zod";
import type { AppRouter } from "@/server/api/root";
import {
  correctAddToCart,
  correctNumbers,
  correctPreviousProduct,
  correctSearch,
  correctShown,
  useCorrections,
} from "./corrections";
import { searchProducts } from "./product-search";
import { replies } from "./replies";
import type { PastSearch } from "./search-reference";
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

/** The latest user message; the model sees only this one. */
export const lastUserMessage = (messages: ModelMessage[]) =>
  messages.filter(({ role }) => role === "user").slice(-1);

export function lastUserText(messages: ModelMessage[]): string {
  const content = lastUserMessage(messages)[0]?.content;
  if (typeof content === "string") return content;
  return (content ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ");
}

const position = z.int().min(1);
const quantity = z.int().min(1);
// Small models send null for a missing value.
const price = z.number().min(0).nullish();
const plainSearchInput = z.object({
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
  size: z.string().trim().min(1).nullish().describe("e.g. M or 43"),
});
// Only the corrections use genderWords, to check the gender against the message.
const searchInput = useCorrections
  ? plainSearchInput.extend({
      genderWords: z
        .string()
        .nullish()
        .describe(
          'the user\'s exact words that state the gender, e.g. "for men"',
        ),
    })
  : plainSearchInput;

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
      inputSchema: searchInput,
      execute: async (modelInput, { messages }): Promise<ToolReply> => {
        const input = correctSearch(modelInput, lastUserText(messages));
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
    // One tool for a shown option and a product of an earlier search: the
    // user does not care in which list the product was.
    addToCart: tool({
      description: "Put a shown option or an earlier product into the cart.",
      inputSchema: z.object({
        number: position.nullish().describe("number of the shown option"),
        name: z.string().trim().min(1).nullish().describe("product name"),
        quantity: quantity.nullish(),
      }),
      execute: (modelInput, { messages }): ToolReply => {
        const message = lastUserText(messages);
        const input = correctAddToCart(modelInput, message, session.searches);
        const shown = correctShown(session, message);
        const add = (option: ProductOption) =>
          addOption(cart, option, input.quantity ?? 1);

        // An option number picks from the list the message refers to.
        if (input.number != null) {
          if (shown.length === 0) return { text: replies.searchFirst, input };
          const option = shown[input.number - 1];
          return {
            text: option ? add(option) : replies.noSuchOption(shown.length),
            input,
          };
        }
        // A name picks the latest matching product of all searches.
        if (input.name) {
          const option = correctPreviousProduct(
            session.searches,
            message,
            input.name,
          );
          return { text: option ? add(option) : replies.notShownBefore, input };
        }
        // Neither: ask which option is meant.
        return {
          text:
            shown.length === 0
              ? replies.searchFirst
              : replies.noSuchOption(shown.length),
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
        const { number } = correctNumbers(modelInput, lastUserText(messages));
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
        const input = correctNumbers(modelInput, lastUserText(messages));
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
