/**
 * The shopping agent. Per message:
 * 1. route    prepareStep: clear words, else the closest intent → tools
 *             (router.ts, toolsByWords in corrections.ts)
 * 2. prompt   prepareStep: rules and examples of these tools, the shown list
 *             or the cart, and the current message
 * 3. model    the AI SDK lets the model call one of these tools, one step
 * 4. correct  execute: values the message states replace the model's
 *             (correct* in corrections.ts)
 * 5. run      execute: the search or cart action (tools.ts)
 * 6. reply    the tool's text is the answer; there is no second model call
 * See doc/agent.md for why the agent works this way.
 */

import type { QueryClient } from "@tanstack/react-query";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import {
  isStepCount,
  ToolLoopAgent,
  type InferAgentUIMessage,
  type LanguageModel,
  type ModelMessage,
} from "ai";
import type { AppRouter } from "@/server/api/root";
import { correctShown, useCorrections } from "./corrections";
import { routeMessage } from "./router";
import {
  addOption,
  createShopTools,
  lastUserMessage,
  lastUserText,
  type ShopSession,
} from "./tools";
import {
  allTools,
  type CartControls,
  type ProductOption,
  type ToolName,
} from "./types";

/** A tool call the way @browser-ai/web-llm asks the model to write it. */
const formatToolCall = (name: string, args: unknown) =>
  `\`\`\`tool_call\n${JSON.stringify({ name, arguments: args })}\n\`\`\``;

// The examples reach the model as earlier turns, so it copies the call format.
const example = (message: string, name: ToolName, args: object) => [
  { role: "user" as const, content: message },
  { role: "assistant" as const, content: formatToolCall(name, args) },
];

/** false: the model always gets every tool and picks one itself (for testing). */
const useRouter = true;

const guides: Record<ToolName, { rule: string; examples: ModelMessage[][] }> = {
  searchProducts: {
    rule: "The user wants or looks for a product",
    examples: [
      example("Hoodie under 30 euro", "searchProducts", {
        query: "hoodie",
        maxPriceEur: 30,
      }),
      example("I need trousers for women", "searchProducts", {
        query: "trousers",
        gender: "female",
        ...(useCorrections ? { genderWords: "for women" } : {}),
      }),
      example("T-shirt in size M", "searchProducts", {
        query: "t-shirt",
        size: "M",
      }),
    ],
  },
  addToCart: {
    rule: "The user picks an option, names a product to buy or says add",
    examples: [
      example("Add 3 of number 4", "addToCart", { number: 4, quantity: 3 }),
      example("I'll take the second one", "addToCart", { number: 2 }),
      example("Add two JKU Hoodie Premium Navy", "addToCart", {
        name: "JKU Hoodie Premium Navy",
        quantity: 2,
      }),
    ],
  },
  removeFromCart: {
    rule: "The user wants an item out of the cart",
    examples: [example("Delete cart item 2", "removeFromCart", { number: 2 })],
  },
  setCartQuantity: {
    rule: "The user changes how many of an item are in the cart",
    examples: [
      example("Make cart item 2 five pieces", "setCartQuantity", {
        number: 2,
        quantity: 5,
      }),
    ],
  },
  clearCart: {
    rule: "The user wants an empty cart",
    examples: [
      example("Clear the cart", "clearCart", {}),
      example("Remove everything from my basket", "clearCart", {}),
    ],
  },
};

const offTopic = "I can only help with shopping here.";

const list = (items: { name: string; variantName: string }[]) =>
  items.length === 0
    ? "none"
    : items
        .map(
          ({ name, variantName }, index) =>
            `${index + 1}. ${name} (${variantName})`,
        )
        .join("\n");

// Short prompts are fast, so the model only reads about the tools it may use.
// The model sees only the examples and the current message: earlier products
// are reached through the searches of the session, and the current state (shown options,
// cart) is part of the instructions.
function instructionsFor(
  tools: ToolName[],
  shown: ProductOption[],
  cart: CartControls,
) {
  // No tool: the router found the message off topic.
  if (tools.length === 0)
    return `You are the assistant of an English web shop. The message is not about shopping. Reply only: ${offTopic}`;

  const rules = tools.map((name) => `- ${guides[name].rule}: ${name}.`);
  const parts = [
    `You are the assistant of an English web shop. Use a tool for every shopping request:
${rules.join("\n")}
Only fill in values the user said. For anything else, reply: ${offTopic}`,
  ];

  // Option numbers refer to the shown list.
  if (tools.includes("addToCart")) parts.push(`Shown options:\n${list(shown)}`);

  // Cart positions refer to the cart.
  if (tools.includes("removeFromCart") || tools.includes("setCartQuantity"))
    parts.push(`Cart:\n${list(cart.lines())}`);

  return parts.join("\n\n");
}

/** The state of one chat: what was shown and searched, and the cart. */
export function createShopSession(
  trpc: TRPCOptionsProxy<AppRouter>,
  queryClient: QueryClient,
  cart: CartControls,
): ShopSession {
  return { trpc, queryClient, cart, shown: [], searches: [] };
}

/**
 * The agent of a model. Pass the session to keep the shown options when the
 * chat switches to another model.
 */
export function createShoppingAgent(
  model: LanguageModel,
  trpc: TRPCOptionsProxy<AppRouter>,
  queryClient: QueryClient,
  cart: CartControls,
  session: ShopSession = createShopSession(trpc, queryClient, cart),
) {
  const agent = new ToolLoopAgent({
    model,
    tools: createShopTools(session),
    // The code answers with the tool result, so there is no second model call.
    stopWhen: isStepCount(1),
    prepareStep: async ({ messages }) => {
      const message = lastUserText(messages);

      // 1. Which tools the model may use for this message.
      let tools: ToolName[];
      if (useRouter) tools = await routeMessage(message, session.searches);
      else tools = [...allTools];

      // 2. What the model reads: the examples of these tools, then the message.
      const examples: ModelMessage[] = [];
      for (const name of tools) examples.push(...guides[name].examples.flat());
      const prompt = [...examples, ...lastUserMessage(messages)];

      // 3. The list that option numbers refer to.
      const shown = correctShown(session, message);

      return {
        messages: prompt,
        activeTools: tools,
        instructions: instructionsFor(tools, shown, cart),
      };
    },
    // Thinking would use up the output tokens before the tool call starts.
    providerOptions: { "web-llm": { extra_body: { enable_thinking: false } } },
    temperature: 0,
    maxOutputTokens: 150,
    maxRetries: 0,
  });

  return {
    agent,
    /** Called when the user clicks a card instead of typing. */
    addOption: (option: ProductOption) => addOption(cart, option),
    reset: () => {
      session.shown = [];
      session.searches = [];
    },
  };
}

export type ShopMessage = InferAgentUIMessage<
  ReturnType<typeof createShoppingAgent>["agent"]
>;
