/**
 * Every rule that corrects the model, in one place. They act twice a message:
 * 1. Before the model call: clear words pick the tool (toolsByWords) and the
 *    option list the prompt shows (correctShown).
 * 2. After the model call, before the tool runs: what the message states
 *    unambiguously replaces the model's arguments (correct*).
 * With useCorrections = false the model's choice and arguments go through,
 * and the model is not asked for genderWords, which only these rules use.
 * normalizeSize is no correction: it spells sizes the way the catalog does.
 */
import { normalizeSize } from "./product-options";
import {
  findByModelName,
  pastOptions,
  singular,
  type PastSearch,
} from "./search-reference";
import type { NumberArgs, ProductOption, SearchArgs, ToolName } from "./types";

export const useCorrections = true;

// ── Building blocks ──────────────────────────────────────────────────────────
const words = (text: string) => text.split(" ");
const numberWords = words("one two three four five six seven eight nine ten");
const ordinals = words("first second third fourth fifth");
const count = String.raw`(\d+|${numberWords.join("|")})`;
const euro = String.raw`(?:€|euros?\b|eur\b)`;
const decimal = String.raw`(\d+(?:[.,]\d{1,2})?)`;
const amount = String.raw`(?:€\s*)?${decimal}(?:\s*${euro})?`;
const optionWord = String.raw`(?:number|no\.?|nr\.?|item|option|position)`;
const buyWord = "(?:add|put|take|buy|want|get|need|order|have)";
const rx = (source: string, flags = "i") => new RegExp(source, flags);
// "one" that ends the phrase is a pronoun ("the red one", "add one to the
// cart"); else it is a number ("add one jacket").
const phraseEnd = String.raw`\s*(?:$|[.,!?;:]|(?:please|to|into|in|for|from|instead)\b)`;
// "this" and "that" point at an option only alone: not in "add this hoodie".
const pronoun = rx(
  String.raw`\bit\b|\b(?:this|that)\b(?=\s+one\b|${phraseEnd})|\bone\b(?=${phraseEnd})`,
);
const otherNumbers = [...numberWords.slice(1), ...ordinals].join("|");
const anyNumber = rx(
  String.raw`\b(?:\d+|one\b(?!${phraseEnd})|${otherNumbers})\b`,
);

const toAmount = (text?: string) =>
  text === undefined ? undefined : Number(text.replace(",", "."));
const toCount = (text: string) => {
  const word = numberWords.indexOf(text.toLowerCase());
  return word === -1 ? Number(text) : word + 1;
};
const toOrdinal = (text: string) => ordinals.indexOf(text.toLowerCase()) + 1;
const positive = (value?: number) =>
  value !== undefined && value > 0 ? value : undefined;

/** The only value the patterns find; undefined if there is none or several. */
function only<T>(message: string, patterns: RegExp[], parse: (s: string) => T) {
  const found = new Set(
    patterns.flatMap((pattern) =>
      [...message.matchAll(pattern)].map((match) => parse(match[1] ?? "")),
    ),
  );
  return found.size === 1 ? [...found][0] : undefined;
}

// ── Prices ───────────────────────────────────────────────────────────────────
const lowerThan =
  "(?:under|below|less than|cheaper than|at most|up to|max(?:imum)?)";
const higherThan = "(?:over|above|more than|at least|min(?:imum)?)";
const between = rx(String.raw`\bbetween\s+${amount}\s+and\s+${amount}`);
const below = rx(String.raw`\b${lowerThan}\s+${amount}`);
const above = rx(String.raw`\b${higherThan}\s+${amount}`);
// An amount that is a price only because of its currency: "100€", "€ 80".
const bare = rx(String.raw`(?:€\s*${decimal}|${decimal}\s*${euro})`);

function statedPrices(message: string) {
  const range = between.exec(message);
  if (range) {
    // "between 80 and 20" means the same as "between 20 and 80".
    const amounts = [toAmount(range[1]) ?? 0, toAmount(range[2]) ?? 0];
    return { min: Math.min(...amounts), max: Math.max(...amounts) };
  }
  const min = toAmount(above.exec(message)?.[1]);
  const max = toAmount(below.exec(message)?.[1]);
  if (min !== undefined || max !== undefined) return { min, max };
  // A price without a word for its direction is a budget: "jacket and 100€".
  const budget = bare.exec(message);
  return { min: undefined, max: toAmount(budget?.[1] ?? budget?.[2]) };
}

export function withStatedPrices<T extends SearchArgs>(
  input: T,
  message: string,
): T {
  const { min, max } = statedPrices(message);
  // Small models invent prices, so only a price the message states counts.
  if (min === undefined && max === undefined)
    return { ...input, minPriceEur: undefined, maxPriceEur: undefined };
  const query = [between, below, above, bare]
    .reduce((text, pattern) => text.replace(pattern, " "), input.query)
    .replace(/\s+/g, " ")
    .trim();
  const prices = { minPriceEur: min, maxPriceEur: max };
  return { ...input, ...prices, query: query || input.query };
}

// ── Option numbers and quantities ────────────────────────────────────────────
const optionNumber = rx(String.raw`\b${optionWord}\s*${count}\b`, "gi");
// "the second one", "the first option", or an ordinal at the end.
const ordinalEnd = String.raw`(?=\s+(?:one|option|item|product|result)\b|\s*[.!?]?\s*$)`;
const ordinal = rx(String.raw`\b(${ordinals.join("|")})\b${ordinalEnd}`, "gi");
// "3 of number 1", "two pieces", "2x"; not the "2" of "number 2 of".
const notAnOption = String.raw`(?<!\b${optionWord}\s*)`;
const pieces = String.raw`\s*(?:x\b|times\b|pieces\b|pcs\b|of\b)`;
// "I want two JKU T-Shirts", but not "I want 30 euro".
const quantities = [
  rx(String.raw`${notAnOption}\b${count}${pieces}`, "gi"),
  rx(String.raw`\b${buyWord}\s+${count}\b(?!\s*${euro})`, "gi"),
];
const quantityTo = rx(String.raw`\bto ${count}\b`, "gi");

/** Whether the message has a number at all: "add 9", "two", "the third". */
export const statesNumber = (message: string) => anyNumber.test(message);

/** Whether the message points at an option: "add it", "this one". */
export const pointsAtOption = (message: string) => pronoun.test(message);

/** The option the message picks: "number 2", "number two", "the second one". */
export const statedOptionNumber = (message: string) =>
  positive(only(message, [optionNumber], toCount)) ??
  positive(only(message, [ordinal], toOrdinal));

/** How many the message asks for: "3 of", "two pieces", "I want two …". */
export const statedQuantity = (message: string) =>
  positive(only(message, quantities, toCount)) ??
  positive(only(message, [quantityTo], toCount));

export function withStatedNumbers<T extends NumberArgs>(
  input: T,
  message: string,
): T {
  const number = statedOptionNumber(message);
  const quantity = statedQuantity(message);
  return {
    ...input,
    ...(number === undefined ? {} : { number }),
    ...(quantity === undefined ? {} : { quantity }),
  };
}

// ── Sizes ────────────────────────────────────────────────────────────────────
const letterSize = "(?:xxs|xs|s|m|l|xl|xxl|xxxl)";
const sizeName = "(?:extra small|extra large|small|medium|large)";
const shoeSize = String.raw`\d{2}(?:[.,]5)?`;
const sizePatterns = [
  rx(String.raw`\bsize\s*:?\s*(${letterSize}|${sizeName}|${shoeSize})\b`, "gi"),
  rx(String.raw`\b(${letterSize}|${sizeName}|\d{2})\s+size\b`, "gi"),
  rx(String.raw`\bin\s+(${sizeName})\b`, "gi"),
  rx(String.raw`\beu\s*(${shoeSize})\b`, "gi"),
  // Upper case only, so "a" or "I" are no sizes.
  /\b(XXS|XS|S|M|L|XL|XXL|XXXL)\b/g,
];

/** The size the message asks for, if exactly one. */
export const statedSize = (message: string) =>
  only(message, sizePatterns, normalizeSize);

export function withStatedSize<T extends SearchArgs>(
  input: T,
  message: string,
): T {
  const stated = statedSize(message);
  if (stated) return { ...input, size: stated };
  const { size } = input;
  const named = size != null && namesSize(message, size);
  return { ...input, size: named ? normalizeSize(size) : undefined };
}

/**
 * The model may only keep a size that is a word of the message. Letter sizes
 * count in upper case only, so "I'm" or "men's" name no size.
 */
function namesSize(message: string, size: string) {
  const letters = rx(`^${letterSize}$`).test(size);
  const escaped = (letters ? size.toUpperCase() : size).replace(/\W/g, "\\$&");
  const word = String.raw`(?<![\w'’])${escaped}(?![\w'’])`;
  return rx(word, letters ? "" : "i").test(message);
}

// ── Gender ───────────────────────────────────────────────────────────────────
// prettier-ignore
const genderWord = /\b((wo)?m[ae]ns?|(fe)?male|lady|ladies|boys?|girls?|guys?|gents?|gentlem[ae]n|unisex|his|him|her|wife|husband|sons?|daughters?|girlfriend|boyfriend|mother|father)\b/i;

/**
 * Keeps the gender of the model only if it quotes words of the message that
 * state it, so an invented gender ("summer outfit" → female) is dropped.
 */
export function withQuotedGender<T extends SearchArgs>(
  input: T,
  message: string,
): Omit<T, "genderWords"> {
  const { genderWords, ...rest } = input;
  const straight = (text: string) => text.replace(/’/g, "'");
  const quote = genderWords && straight(genderWords.trim().toLowerCase());
  // Whole words only: "son" is not quoted from "season", "men" not from "women".
  const escaped = quote?.replace(/\W/g, "\\$&");
  const quoted =
    !!quote &&
    genderWord.test(quote) &&
    rx(String.raw`(?<![a-z])${escaped}(?![a-z])`).test(straight(message));
  return { ...rest, gender: quoted ? rest.gender : undefined };
}

// ── Earlier searches ─────────────────────────────────────────────────────────
type Shown = { shown: ProductOption[]; searches: PastSearch[] };

/** "rainjackets" and "rain jackets" both name the search "rain jacket". */
function mentions(message: string, query: string) {
  const wanted = singular(query);
  const parts = message.toLowerCase().split(/[^a-z0-9]+/);
  for (let start = 0; start < parts.length; start++) {
    let joined = "";
    for (const part of parts.slice(start)) {
      joined += singular(part);
      if (joined === wanted) return true;
      if (joined.length > wanted.length) break;
    }
  }
  return false;
}

const lastWord = (query: string) => query.trim().split(/\s+/).at(-1) ?? query;
// prettier-ignore
const previousSearch = /\b(previous|last|earlier|other|older|before)\b.*\b(search|results?|list|options?)\b|\b(search|results?|list) before\b/i;
const firstSearch = /\bfirst (search|results?|list)\b/i;

/** The search the message points at without naming it: "the previous search". */
function pointedSearch({ shown, searches }: Shown, message: string) {
  if (firstSearch.test(message)) return searches[0];
  if (!previousSearch.test(message)) return undefined;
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

/** The longest product name that the text contains; the latest on a tie. */
function longestNamed(options: ProductOption[], text: string) {
  const wanted = singular(text);
  const named = options.filter(({ name }) => wanted.includes(singular(name)));
  return named.sort((a, b) => b.name.length - a.name.length)[0];
}

/**
 * The earlier option whose product the message names: "two JKU T-Shirt
 * Classic" picks "JKU T-Shirt Classic", not "JKU T-Shirt Classic Black".
 * The name the model sent is only a fallback, and part of a name is enough.
 */
export function findShownByName(
  searches: PastSearch[],
  message: string,
  modelName?: string,
) {
  const options = pastOptions(searches);
  const part = singular(modelName ?? "");
  const hasPart = ({ name }: ProductOption) =>
    part.length >= 4 && singular(name).includes(part);
  const byModel = longestNamed(options, modelName ?? "");
  return longestNamed(options, message) ?? byModel ?? options.find(hasPart);
}

// ── Tool choice by clear words ───────────────────────────────────────────────
const wantsToBuy = rx(String.raw`\b${buyWord}\b`);
const has = (pattern: RegExp) => (message: string) => pattern.test(message);

/**
 * The first matching rule wins, so the order matters: the cart rules come
 * before the buying words ("take … out" is no purchase), a question before
 * them ("do you have …" is no purchase), a buying word with an option number
 * or a known product before the bare "add", and searching last. A buying word
 * alone is no purchase: "I want a jacket" is a search.
 */
// prettier-ignore
const wordRules: [ToolName, (m: string, s: PastSearch[]) => boolean][] = [
  ["clearCart", has(/\b(empty|clear)\b.*\b(cart|basket|everything)\b|\b(remove|delete) (everything|all)\b/i)],
  ["setCartQuantity", has(/\b(change|set|update|make)\b.*\b(quantity|amount|(cart )?item \d+|position \d+)\b/i)],
  ["removeFromCart", has(/\b(remove|delete)\b|\btake\b.*\bout\b/i)],
  ["searchProducts", (m) => /\bdo you (have|sell)\b/i.test(m) || (/\bis there\b/i.test(m) && !/\b(add|put|take|buy|order)\b/i.test(m))],
  ["addToCart", (m, s) => wantsToBuy.test(m) && (statedOptionNumber(m) !== undefined || findShownByName(s, m) !== undefined)],
  ["addToCart", has(/\b(add|put)\b/i)],
  ["searchProducts", has(/\b(show me|looking for|look for|search|find|i need|i want)\b/i)],
];

// ── What the agent and the tools call ────────────────────────────────────────
/** The one tool that clear words in the message ask for, if any. */
export const toolsByWords = (message: string, searches: PastSearch[] = []) =>
  useCorrections
    ? wordRules.find(([, matches]) => matches(message, searches))?.[0]
    : undefined;

export const correctShown = (session: Shown, message: string) =>
  useCorrections ? shownFor(session, message) : session.shown;

export function correctSearch<T extends SearchArgs>(
  input: T,
  message: string,
): Omit<T, "genderWords"> {
  // Without corrections the schema has no genderWords (see tools.ts).
  if (!useCorrections) return input;
  const priced = withStatedPrices(input, message);
  return withStatedSize(withQuotedGender(priced, message), message);
}

export const correctNumbers = <T extends NumberArgs>(input: T, m: string) =>
  useCorrections ? withStatedNumbers(input, m) : input;

type AddArgs = {
  number?: number | null;
  name?: string | null;
  quantity?: number | null;
};

/**
 * The model's option number counts only if the message has a number, and not
 * if that is the quantity: in "Add two hoodies" or "add one jacket" (with a
 * name) the number is no option. So "add 2" asks which option is meant, while
 * "add 1" without a name picks option 1, as one piece is the default anyway.
 */
function modelNumber(message: string, { number, name }: AddArgs) {
  if (number == null || !statesNumber(message)) return undefined;
  const quantity = statedQuantity(message);
  const isQuantity = quantity === number && (quantity > 1 || !!name);
  return isQuantity ? undefined : number;
}

/**
 * The message decides the option number, the quantity and which earlier
 * product to add, if any. The model may put the quantity into number ("Add
 * two JKU Hoodie"), so its number counts only if the message names no
 * earlier product.
 */
export function correctAddToCart<T extends AddArgs>(
  input: T,
  message: string,
  searches: PastSearch[],
): { input: T; product?: ProductOption } {
  if (!useCorrections) {
    const { name } = input;
    return {
      input,
      product: name ? findByModelName(searches, name) : undefined,
    };
  }
  const named = findShownByName(searches, message);
  const product =
    named ??
    (input.name ? findShownByName(searches, message, input.name) : undefined);
  return {
    input: {
      ...input,
      number:
        statedOptionNumber(message) ??
        (named ? undefined : modelNumber(message, input)),
      name: product?.name ?? input.name,
      quantity: statedQuantity(message) ?? input.quantity,
    },
    product,
  };
}
