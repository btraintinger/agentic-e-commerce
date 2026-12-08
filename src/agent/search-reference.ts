/** Remembers the searches of a chat and finds earlier options by product name. */

import type { ProductOption } from "./types";

/** A search of this chat that found something. */
export interface PastSearch {
  query: string;
  options: ProductOption[];
}

/**
 * Lower case without separators or the plural s of any word:
 * "Rain Jackets" → "rainjacket", "T-Shirts Classic" → "tshirtclassic".
 */
export const singular = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((word) => word.replace(/s$/, ""))
    .join("");

/** Every option found so far, latest search first, each product once. */
export function pastOptions(searches: PastSearch[]): ProductOption[] {
  const seen = new Set<string>();
  return [...searches]
    .reverse()
    .flatMap(({ options }) => options)
    .filter(({ offerId }) => !seen.has(offerId) && seen.add(offerId));
}

/** The earlier option whose product name the model wrote exactly. */
export function findByModelName(searches: PastSearch[], modelName: string) {
  const wanted = singular(modelName);
  return pastOptions(searches).find(({ name }) => singular(name) === wanted);
}
