/** Picks the tools the model may use for a message, by clear words or by intent examples. */

import { embedCatalogText } from "@/catalog/embed-text";
import { toolsByWords } from "./corrections";
import type { PastSearch } from "./search-reference";
import { allTools, type ToolName } from "./types";

type Intent = ToolName | "offTopic";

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

/**
 * The tools the model may use for a message; none if it is off topic. Clear
 * words decide first (a correction), else the closest intent examples.
 */
export async function routeMessage(
  message: string,
  searches: PastSearch[] = [],
): Promise<ToolName[]> {
  const byWords = toolsByWords(message, searches);
  if (byWords) return [byWords];
  const intent = await closestIntent(message);
  if (!intent) return [...allTools];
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
