/**
 * The shopping agent: the model gets the whole chat, a short system prompt
 * (with live cart context) and seven tools, calls them as often as it needs and
 * writes the answer itself. See doc/agent.md.
 */

import {
  type InferAgentUIMessage,
  type LanguageModel,
  ToolLoopAgent,
} from "ai";
import type { Shop } from "./shop";
import { systemPrompt } from "./system-prompt";
import { createShopTools } from "./tools";

/** The agent of a model. The shop outlives it, so a model switch keeps the numbers. */
export function createShoppingAgent(model: LanguageModel, shop: Shop) {
  return new ToolLoopAgent({
    model,
    instructions: systemPrompt,
    tools: createShopTools(shop),
    prepareCall: async (options) => {
      const summary = await shop.cartSummary();
      return {
        ...options,
        instructions: summary ? `${systemPrompt}\n\n${summary}` : systemPrompt,
      };
    },
  });
}

export type ShopMessage = InferAgentUIMessage<
  ReturnType<typeof createShoppingAgent>
>;
