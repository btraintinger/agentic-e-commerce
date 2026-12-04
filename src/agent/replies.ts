/** The fixed texts the agent answers with after a tool ran. */

import type { CartLine, ProductOption } from "./types";

const label = ({ name, variantName }: { name: string; variantName: string }) =>
  `${name} (${variantName})`;

/** Every text the code, not the model, says to the user. */
export const replies = {
  retry: "Sorry, I did not get that. Could you please ask again?",
  failure: "Something went wrong. Please try again later.",
  modelLost:
    "The chat model crashed because the graphics card ran out of memory. Please reload the page.",
  noResults: (query: string) =>
    `Sorry, I found no “${query}” that matches your request.`,
  found: (count: number, query: string) =>
    `I found ${count} option${count === 1 ? "" : "s"} for “${query}”. Which one would you like?`,
  searchFirst: "Please search for a product first, then pick an option.",
  notShownBefore:
    "I can't find that product in the earlier results. Please search for it first.",
  noSuchOption: (count: number) =>
    `Please name an option number from 1 to ${count}.`,
  cartEmpty: "Your cart is empty.",
  noSuchLine: (count: number) =>
    `Please name a cart position from 1 to ${count}.`,
  added: (option: ProductOption, quantity: number) =>
    `Added ${quantity} × ${label(option)} to your cart.`,
  removed: (line: CartLine) => `Removed ${label(line)} from your cart.`,
  quantitySet: (line: CartLine, quantity: number) =>
    `Changed ${label(line)} to ${quantity} in your cart.`,
  cleared: "Your cart is now empty.",
} as const;
