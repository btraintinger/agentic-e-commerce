/** Remembers the searches of a chat and finds earlier options by product name. */

import type { ProductOption } from "./types";

/** A search of this chat that found something. */
export interface PastSearch {
  query: string;
  options: ProductOption[];
}

/** Lower case without separators or a plural s: "Rain Jackets" → "rainjacket". */
export const singular = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/s$/, "");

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
