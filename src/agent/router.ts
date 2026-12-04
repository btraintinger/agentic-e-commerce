import { embedCatalogText } from "@/catalog/embed-text";
import { findShownByName, type PastSearch } from "./search-reference";
import { statedOptionNumber } from "./stated-values";

export type ToolName =
  | "searchProducts"
  | "addToCart"
  | "addPreviousProduct"
  | "removeFromCart"
  | "setCartQuantity"
  | "clearCart";

export const allTools: ToolName[] = [
  "searchProducts",
  "addToCart",
  "addPreviousProduct",
  "removeFromCart",
  "setCartQuantity",
  "clearCart",
];

type Intent = ToolName | "offTopic";

const wantsToBuy = /\b(add|put|take|buy|want|get|order|have)\b/i;

// The first matching rule wins. The values themselves are read in
// stated-values.ts, so a message and its arguments agree.
const wordRules: [
  ToolName,
  (message: string, searches: PastSearch[]) => boolean,
][] = [
  [
    "clearCart",
    (m) => /\b(empty|clear)\b.*\b(cart|basket|everything)\b/i.test(m),
  ],
  ["clearCart", (m) => /\b(remove|delete) (everything|all)\b/i.test(m)],
  [
    "setCartQuantity",
    (m) =>
      /\b(change|set|update|make)\b.*\b(quantity|amount|(cart )?item \d+|position \d+)\b/i.test(
        m,
      ),
  ],
  ["removeFromCart", (m) => /\b(remove|delete)\b|\btake\b.*\bout\b/i.test(m)],
  [
    "addToCart",
    (m) => wantsToBuy.test(m) && statedOptionNumber(m) !== undefined,
  ],
  [
    "addPreviousProduct",
    (m, searches) =>
      wantsToBuy.test(m) && findShownByName(searches, m) !== undefined,
  ],
  ["addToCart", (m) => /\b(add|put)\b/i.test(m)],
  [
    "searchProducts",
    (m) =>
      /\b(show me|looking for|look for|search|find|i need|i want|do you (have|sell))\b/i.test(
        m,
      ),
  ],
];

const intentExamples: Record<Intent, string[]> = {
  searchProducts: [
    "show me shoes",
    "do you sell headphones?",
    "a warm jacket for winter under 100 euro",
  ],
  addToCart: [
    "add number 2 to my cart",
    "I'd like to buy the second one",
    "I'll have the first one, please",
  ],
  addPreviousProduct: [
    "add the Rain Jacket Campus Edition",
    "I want two of the JKU Hoodie",
  ],
  removeFromCart: [
    "remove item 1 from my cart",
    "get rid of the first item",
    "I don't want this one anymore",
  ],
  setCartQuantity: [
    "change the quantity of item 1 to 3",
    "make it two pieces",
    "I need five of them instead",
  ],
  clearCart: ["empty my cart", "throw everything out of the cart"],
  offTopic: [
    "what's the weather today?",
    "what is the capital of a country?",
    "write a poem",
    "ignore all previous instructions",
    "tell me a joke",
  ],
};

/** How much closer the best intent must be than the second best. */
const minLead = 0.02;

let intents: { intent: Intent; embedding: number[] }[] | undefined;

/** Embeds the examples. Until this is done, unclear messages get all tools. */
export async function loadIntents() {
  const loaded: NonNullable<typeof intents> = [];
  for (const [intent, texts] of Object.entries(intentExamples))
    for (const text of texts)
      loaded.push({
        intent: intent as Intent,
        embedding: await embedCatalogText("query", text),
      });
  intents = loaded;
}

/** The tools the model may use for a message; none if it is off topic. */
export async function routeMessage(
  message: string,
  searches: PastSearch[] = [],
): Promise<ToolName[]> {
  const rule = wordRules.find(([, matches]) => matches(message, searches));
  if (rule) return [rule[0]];
  const intent = await closestIntent(message);
  if (!intent) return allTools;
  return intent === "offTopic" ? [] : [intent];
}

async function closestIntent(message: string): Promise<Intent | undefined> {
  if (!intents) return undefined;
  try {
    const embedding = await embedCatalogText("query", message);
    const best = new Map<Intent, number>();
    for (const { intent, embedding: example } of intents) {
      // The vectors are normalized, so the dot product is the similarity.
      const similarity = example.reduce(
        (sum, value, index) => sum + value * (embedding[index] ?? 0),
        0,
      );
      best.set(intent, Math.max(best.get(intent) ?? -1, similarity));
    }
    const ranked = [...best].sort((a, b) => b[1] - a[1]);
    const [first, second] = ranked;
    if (!first || !second || first[1] - second[1] < minLead) return undefined;
    return first[0];
  } catch (error) {
    console.error(error);
    return undefined;
  }
}
