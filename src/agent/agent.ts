import type { QueryClient } from "@tanstack/react-query";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import {
  isStepCount,
  ToolLoopAgent,
  type InferAgentUIMessage,
  type LanguageModel,
} from "ai";
import type { AppRouter } from "@/server/api/root";
import { formatToolCall, lastUserText, recentMessages } from "./history";
import { allTools, routeMessage, type ToolName } from "./router";
import { shownFor } from "./search-reference";
import { addOption, createShopTools, type ShopSession } from "./tools";
import type { CartControls, ProductOption } from "./types";

const example = (message: string, name: ToolName, args: object) =>
  `User: ${message}\n${formatToolCall(name, args)}`;

const guides: Record<ToolName, { rule: string; examples: string[] }> = {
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
        genderWords: "for women",
      }),
      example("T-shirt in size M", "searchProducts", {
        query: "t-shirt",
        size: "M",
      }),
    ],
  },
  addToCart: {
    rule: "The user picks an option or says add",
    examples: [
      example("Add 3 of number 4", "addToCart", { number: 4, quantity: 3 }),
      example("I'll take the second one", "addToCart", { number: 2 }),
    ],
  },
  addPreviousProduct: {
    rule: "The user names a product from earlier results to buy",
    examples: [
      example("Add two JKU Hoodie Premium Navy", "addPreviousProduct", {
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
    examples: [example("Clear the cart", "clearCart", {})],
  },
};

/** false: the model always gets every tool and picks one itself (for testing). */
const useRouter = true;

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
// The provider drops earlier tool calls from the history, and clicks never
// reach the model, so the current state is part of the instructions.
function instructionsFor(
  tools: ToolName[],
  shown: ProductOption[],
  cart: CartControls,
) {
  if (tools.length === 0)
    return `You are the assistant of an English web shop. The message is not about shopping. Reply only: ${offTopic}`;
  return [
    `You are the assistant of an English web shop. Use a tool for every shopping request:
${tools.map((name) => `- ${guides[name].rule}: ${name}.`).join("\n")}
Only fill in values the user said. For anything else, reply: ${offTopic}`,
    `Examples:\n${tools.flatMap((name) => guides[name].examples).join("\n")}`,
    ...(tools.includes("addToCart") ? [`Shown options:\n${list(shown)}`] : []),
    ...(tools.includes("removeFromCart") || tools.includes("setCartQuantity")
      ? [`Cart:\n${list(cart.lines())}`]
      : []),
  ].join("\n\n");
}

export function createShoppingAgent(
  model: LanguageModel,
  trpc: TRPCOptionsProxy<AppRouter>,
  queryClient: QueryClient,
  cart: CartControls,
) {
  const session: ShopSession = {
    trpc,
    queryClient,
    cart,
    shown: [],
    searches: [],
  };
  const agent = new ToolLoopAgent({
    model,
    tools: createShopTools(session),
    // The code answers with the tool result, so there is no second model call.
    stopWhen: isStepCount(1),
    prepareStep: async ({ messages }) => {
      const message = lastUserText(messages);
      const tools = useRouter
        ? await routeMessage(message, session.searches)
        : allTools;
      return {
        messages: recentMessages(messages),
        activeTools: tools,
        instructions: instructionsFor(tools, shownFor(session, message), cart),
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
