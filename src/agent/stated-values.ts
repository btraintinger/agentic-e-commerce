/**
 * Reads values that a message states unambiguously. They win over the values
 * of the model; whatever the message does not state stays as the model sent it.
 * The router uses the same readers, so a pattern lives only here.
 */

const amount = String.raw`(?:€\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*(?:€|euros?\b|eur\b))?`;
/** An amount that is a price only because of its currency: "100€", "€ 80". */
const currencyAmount = String.raw`(?:€\s*(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?\b|eur\b))`;
const below = String.raw`(?:under|below|less than|cheaper than|at most|up to|max(?:imum)?)`;
const above = String.raw`(?:over|above|more than|at least|min(?:imum)?)`;
const betweenPattern = new RegExp(
  String.raw`\bbetween\s+${amount}\s+and\s+${amount}`,
  "i",
);
const belowPattern = new RegExp(String.raw`\b${below}\s+${amount}`, "i");
const abovePattern = new RegExp(String.raw`\b${above}\s+${amount}`, "i");
const currencyPattern = new RegExp(currencyAmount, "i");

const numberWords = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
const ordinals = ["first", "second", "third", "fourth", "fifth"];

const count = String.raw`(\d+|${numberWords.join("|")})`;
const optionWord = String.raw`(?:number|no\.?|nr\.?|item|option|position)`;
const optionNumberPattern = new RegExp(
  String.raw`\b${optionWord}\s*${count}\b`,
  "gi",
);
/** "the second one", "the first option", or an ordinal at the end. */
const ordinalPattern = new RegExp(
  String.raw`\b(${ordinals.join("|")})\b(?=\s+(?:one|option|item|product|result)\b|\s*[.!?]?\s*$)`,
  "gi",
);
const quantityPatterns = [
  // "3 of number 1", "two pieces", "2x"; not the "2" of "number 2 of".
  new RegExp(
    String.raw`(?<!\b${optionWord}\s*)\b${count}\s*(?:x\b|times\b|pieces\b|pcs\b|of\b)`,
    "gi",
  ),
  // "I want two JKU T-Shirts"
  new RegExp(
    String.raw`\b(?:want|take|buy|add|get|need|order|have)\s+${count}\b(?!\s*(?:€|euros?\b|eur\b))`,
    "gi",
  ),
];
const quantityToPattern = new RegExp(String.raw`\bto ${count}\b`, "gi");

const toAmount = (text: string | undefined) =>
  text === undefined ? undefined : Number(text.replace(",", "."));

function toCount(text: string) {
  const word = numberWords.indexOf(text.toLowerCase());
  return word === -1 ? Number(text) : word + 1;
}

/** The only value the patterns find; undefined if there is none or several. */
function only(
  message: string,
  patterns: RegExp[],
  parse: (text: string) => number,
) {
  const found = new Set(
    patterns.flatMap((pattern) =>
      [...message.matchAll(pattern)].map((match) => parse(match[1] ?? "")),
    ),
  );
  const [value] = found;
  return found.size === 1 && value !== undefined && value > 0
    ? value
    : undefined;
}

/** The option the message picks: "number 2", "number two", "the second one". */
export const statedOptionNumber = (message: string) =>
  only(message, [optionNumberPattern], toCount) ??
  only(
    message,
    [ordinalPattern],
    (text) => ordinals.indexOf(text.toLowerCase()) + 1,
  );

/** How many the message asks for: "3 of", "two pieces", "I want two …". */
export const statedQuantity = (message: string) =>
  only(message, quantityPatterns, toCount) ??
  only(message, [quantityToPattern], toCount);

function statedPrices(message: string) {
  const between = betweenPattern.exec(message);
  if (between) return { min: toAmount(between[1]), max: toAmount(between[2]) };
  const min = toAmount(abovePattern.exec(message)?.[1]);
  const max = toAmount(belowPattern.exec(message)?.[1]);
  if (min !== undefined || max !== undefined) return { min, max };
  // A price without a word for its direction is a budget: "jacket and 100€".
  const bare = currencyPattern.exec(message);
  return { min: undefined, max: toAmount(bare?.[1] ?? bare?.[2]) };
}

interface SearchInput {
  query: string;
  minPriceEur?: number | null;
  maxPriceEur?: number | null;
}

export function withStatedPrices<T extends SearchInput>(
  input: T,
  message: string,
): T {
  const { min, max } = statedPrices(message);
  // A price the message does not state comes from older messages.
  if (min === undefined && max === undefined)
    return { ...input, minPriceEur: undefined, maxPriceEur: undefined };
  const query = [betweenPattern, belowPattern, abovePattern, currencyPattern]
    .reduce((text, pattern) => text.replace(pattern, " "), input.query)
    .replace(/\s+/g, " ")
    .trim();
  return {
    ...input,
    query: query || input.query,
    minPriceEur: min,
    maxPriceEur: max,
  };
}

export function withStatedNumbers<
  T extends { number: number; quantity?: number | null },
>(input: T, message: string): T {
  const number = statedOptionNumber(message);
  const quantity = statedQuantity(message);
  return {
    ...input,
    ...(number === undefined ? {} : { number }),
    ...(quantity === undefined ? {} : { quantity }),
  };
}

const sizeNames: Record<string, string> = {
  "extra small": "XS",
  small: "S",
  medium: "M",
  large: "L",
  "extra large": "XL",
};
const letterSize = String.raw`(?:xxs|xs|s|m|l|xl|xxl|xxxl)`;
const sizeName = String.raw`(?:extra small|extra large|small|medium|large)`;
const sizePatterns = [
  new RegExp(
    String.raw`\bsize\s*:?\s*(${letterSize}|${sizeName}|\d{2}(?:[.,]5)?)\b`,
    "gi",
  ),
  new RegExp(String.raw`\b(${letterSize}|${sizeName}|\d{2})\s+size\b`, "gi"),
  new RegExp(String.raw`\bin\s+(${sizeName})\b`, "gi"),
  new RegExp(String.raw`\beu\s*(\d{2}(?:[.,]5)?)\b`, "gi"),
  // Upper case only, so "a" or "I" are no sizes.
  /\b(XXS|XS|S|M|L|XL|XXL|XXXL)\b/g,
];

/** "Small", "s", "43" → "S", "S", "43"; the way the catalog names sizes. */
export const normalizeSize = (size: string) =>
  sizeNames[size.toLowerCase()] ?? size.toUpperCase().replace(",", ".");

/** The size the message asks for, if exactly one. */
export function statedSize(message: string): string | undefined {
  const found = new Set(
    sizePatterns.flatMap((pattern) =>
      [...message.matchAll(pattern)].map((match) =>
        normalizeSize(match[1] ?? ""),
      ),
    ),
  );
  const [size] = found;
  return found.size === 1 ? size : undefined;
}

/**
 * Keeps the gender of the model only if it quotes words of the message that
 * state it, so an invented gender ("summer outfit" → female) is dropped.
 */
export function withQuotedGender<
  T extends { gender?: string | null; genderWords?: string | null },
>(input: T, message: string): Omit<T, "genderWords"> {
  const { genderWords, ...rest } = input;
  const quote = genderWords?.trim().toLowerCase();
  const quoted = !!quote && message.toLowerCase().includes(quote);
  return { ...rest, gender: quoted ? rest.gender : undefined };
}

export function withStatedSize<T extends { size?: string | null }>(
  input: T,
  message: string,
): T {
  const stated = statedSize(message);
  if (stated) return { ...input, size: stated };
  // The model may only keep a size that the message names.
  const named =
    input.size != null &&
    new RegExp(String.raw`\b${input.size.replace(/\W/g, "\\$&")}\b`, "i").test(
      message,
    );
  return {
    ...input,
    size: named ? normalizeSize(input.size ?? "") : undefined,
  };
}
