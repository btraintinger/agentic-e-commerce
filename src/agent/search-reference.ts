import type { ProductOption } from "./types";

export interface PastSearch {
  query: string;
  options: ProductOption[];
}

interface Shown {
  shown: ProductOption[];
  searches: PastSearch[];
}

/** Lower case without separators or a plural s: "Rain Jackets" → "rainjacket". */
const normalize = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]/g, "");
const singular = (text: string) => normalize(text).replace(/s$/, "");

function mentions(message: string, query: string) {
  const words = message.split(/[^a-zA-Z0-9-]+/).filter(Boolean);
  const wanted = singular(query);
  if (!wanted) return false;
  // "rainjackets" and "rain jackets" both name the search "rain jacket".
  return words.some((_, start) =>
    words
      .slice(start)
      .some(
        (_word, length) =>
          singular(words.slice(start, start + length + 1).join("")) === wanted,
      ),
  );
}

const lastWord = (query: string) => query.trim().split(/\s+/).at(-1) ?? query;

const previousPattern =
  /\b(previous|last|earlier|other|older|before)\b.*\b(search|results?|list|options?)\b|\b(search|results?|list) before\b/i;
const firstPattern = /\bfirst (search|results?|list)\b/i;

/** The search the message points at without naming it: "the previous search". */
function pointedSearch({ shown, searches }: Shown, message: string) {
  if (firstPattern.test(message)) return searches[0];
  if (!previousPattern.test(message)) return undefined;
  // The list on screen is the latest search unless that one found nothing.
  return searches.at(searches.at(-1)?.options === shown ? -2 : -1);
}

/**
 * The list an option number refers to: the search the message points at
 * ("number 3 of the rain jackets", "of the previous search"), otherwise the
 * list shown last.
 */
export function shownFor(session: Shown, message: string): ProductOption[] {
  const latestFirst = [...session.searches].reverse();
  const named =
    pointedSearch(session, message) ??
    latestFirst.find(({ query }) => mentions(message, query)) ??
    // "the jackets" may stand for "rain jacket".
    latestFirst.find(({ query }) => mentions(message, lastWord(query)));
  return named?.options ?? session.shown;
}

/** Every option found so far, latest search first, each product once. */
function pastOptions(searches: PastSearch[]): ProductOption[] {
  const seen = new Set<string>();
  return [...searches]
    .reverse()
    .flatMap(({ options }) => options)
    .filter(({ offerId }) => !seen.has(offerId) && seen.add(offerId));
}

/** The longest product name that the text contains; the latest on a tie. */
function longestNamed(options: ProductOption[], text: string) {
  const wanted = singular(text);
  return options
    .filter(({ name }) => wanted.includes(singular(name)))
    .reduce<ProductOption | undefined>(
      (best, option) =>
        !best || option.name.length > best.name.length ? option : best,
      undefined,
    );
}

/**
 * The earlier option whose product the message names: "two JKU T-Shirt
 * Classic" picks "JKU T-Shirt Classic", not "JKU T-Shirt Classic Black".
 * The name the model sent is only a fallback.
 */
export function findShownByName(
  searches: PastSearch[],
  message: string,
  modelName?: string,
): ProductOption | undefined {
  const options = pastOptions(searches);
  const fromMessage = longestNamed(options, message);
  if (fromMessage || !modelName) return fromMessage;
  const wanted = singular(modelName);
  return (
    longestNamed(options, modelName) ??
    (wanted.length >= 4
      ? options.find(({ name }) => singular(name).includes(wanted))
      : undefined)
  );
}
