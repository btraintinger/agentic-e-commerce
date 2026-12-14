import { DirectChatTransport, readUIMessageStream } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { beforeEach, expect, test, vi } from "vitest";
import { createShoppingAgent, type ShopMessage } from "@/agent/agent";
import { createShop } from "@/agent/shop";
import type { CatalogProduct } from "@/catalog/types";
import { fakeCatalog } from "../../support/fake-catalog";
import {
  categories,
  fakeCart,
  jacket,
  mug,
  soldOut,
} from "../../support/shop-fixtures";

vi.mock("server-only", () => ({}));

const { embedCatalogText } = vi.hoisted(() => ({ embedCatalogText: vi.fn() }));
vi.mock("@/catalog/embed-text", () => ({ embedCatalogText }));

beforeEach(() => {
  embedCatalogText
    .mockReset()
    .mockResolvedValue(
      Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0)),
    );
});

type Call = { tool: string; input: unknown };

const usage = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A shop whose model answers with the given tool calls or texts, one per step. */
function setup(
  answers: (Call | string)[],
  products: CatalogProduct[] = [jacket, mug],
) {
  let step = 0;
  const model = new MockLanguageModelV4({
    doStream: () => {
      const answer = answers[step++];
      if (answer === undefined) throw new Error("Unexpected model call");
      const finish = (unified: "stop" | "tool-calls") => ({
        type: "finish" as const,
        finishReason: { unified, raw: undefined },
        usage,
      });
      return Promise.resolve({
        stream:
          typeof answer === "string"
            ? convertArrayToReadableStream([
                { type: "text-start" as const, id: "t" },
                { type: "text-delta" as const, id: "t", delta: answer },
                { type: "text-end" as const, id: "t" },
                finish("stop"),
              ])
            : convertArrayToReadableStream([
                {
                  type: "tool-call" as const,
                  toolCallId: `call-${step}`,
                  toolName: answer.tool,
                  input: JSON.stringify(answer.input),
                },
                finish("tool-calls"),
              ]),
      });
    },
  });

  const catalog = fakeCatalog(products);
  const cart = fakeCart();
  const shop = createShop(catalog.trpc, catalog.queryClient, cart);
  const { answer, validate } = catalog;
  const agent = createShoppingAgent(model, shop);
  const transport = new DirectChatTransport({ agent });
  const messages: ShopMessage[] = [];

  /** Sends one message the way useChat does and returns the new parts. */
  async function send(text: string) {
    messages.push({
      id: `u${messages.length}`,
      role: "user",
      parts: [{ type: "text", text }],
    });
    const stream = await transport.sendMessages({
      trigger: "submit-message",
      chatId: "chat",
      messageId: undefined,
      messages,
      abortSignal: undefined,
    });
    let reply: ShopMessage | undefined;
    for await (const message of readUIMessageStream<ShopMessage>({ stream }))
      reply = message;
    if (!reply) throw new Error("No reply");
    messages.push({ ...reply, id: `a${messages.length}` });
    return reply.parts.filter(({ type }) => type !== "step-start");
  }

  const prompt = (call = -1) =>
    JSON.stringify(model.doStreamCalls.at(call)?.prompt);
  return { model, cart, shop, messages, send, prompt, answer, validate };
}

const search: Call = {
  tool: "searchProducts",
  input: { query: "rain jacket", maxPriceEur: 150 },
};

test("one message can take several steps: search, add to cart, then the model answers", async () => {
  const { send, model, cart } = setup([
    search,
    {
      tool: "addToCart",
      input: { product: 1, variant: "navy m", vendor: "nordic", quantity: 2 },
    },
    "Two navy jackets are in your cart.",
  ]);

  const parts = await send("Put two navy rain jackets in size M in my cart");

  expect(parts.map(({ type }) => type)).toEqual([
    "tool-searchProducts",
    "tool-addToCart",
    "text",
  ]);
  expect(parts[0]).toMatchObject({
    state: "output-available",
    output: {
      products: [
        { product: 1, name: "Rain Jacket" },
        { product: 2, name: "Mug" },
      ],
    },
  });
  expect(parts[1]).toMatchObject({
    state: "output-available",
    output: {
      action: "Added 2 × Rain Jacket (Navy / M, Nordic Gear).",
      shipments: [
        { items: [{ product: 1, variant: "Navy / M", quantity: 2 }] },
      ],
    },
  });
  expect(parts[2]).toMatchObject({
    text: "Two navy jackets are in your cart.",
  });
  expect(model.doStreamCalls).toHaveLength(3);
  expect(cart.items()).toEqual([{ offerId: "o-navy-m-nord", quantity: 2 }]);
});

test("the model gets the seven tools, a short role prompt and no forced settings", async () => {
  const { send, model } = setup(["Hello!"]);

  await send("Hi");

  const [call] = model.doStreamCalls;
  expect(call?.tools?.map((tool) => tool.name).sort()).toEqual([
    "addToCart",
    "clearCart",
    "compareProducts",
    "listCategories",
    "removeFromCart",
    "searchProducts",
    "viewCart",
  ]);
  expect(call?.maxOutputTokens).toBeUndefined();
  expect(call?.temperature).toBeUndefined();
  expect(call?.providerOptions).toBeUndefined();
  const [system] = call?.prompt ?? [];
  expect(system).toMatchObject({ role: "system" });
  expect(JSON.stringify(system)).toContain("Current cart: empty.");
  expect(JSON.stringify(system).length).toBeLessThan(720);
  // No examples: the prompt is the system message and the user message.
  expect(call?.prompt.map(({ role }) => role)).toEqual(["system", "user"]);
});

test("the model gets the whole chat, with earlier tool calls and results", async () => {
  const { send, model, prompt } = setup([
    search,
    "I found a jacket.",
    { tool: "addToCart", input: { product: 1, variant: "red", quantity: 1 } },
    "Done.",
  ]);

  await send("Show me a rain jacket");
  await send("Add the red one");

  // The second turn starts at call 3 and holds everything said before.
  const roles = model.doStreamCalls[2]?.prompt.map(({ role }) => role);
  expect(roles).toEqual([
    "system",
    "user",
    "assistant",
    "tool",
    "assistant",
    "user",
  ]);
  const text = prompt(2);
  for (const earlier of [
    "Show me a rain jacket",
    "searchProducts",
    "rain jacket",
    "Rain Jacket",
    "I found a jacket.",
    "Add the red one",
  ])
    expect(text).toContain(earlier);
});

test("prepareCall injects live cart context after direct UI mutations", async () => {
  const { send, shop, model } = setup([
    search,
    "Found.",
    "You have one red jacket.",
  ]);
  await send("Show me a rain jacket");

  // User clicks Add directly on the ProductCard — no synthetic chat message is appended.
  shop.addOffer("o-red-m-acme");

  await send("What is in my cart?");

  const [system] = model.doStreamCalls.at(-1)?.prompt ?? [];
  expect(system).toMatchObject({ role: "system" });
  expect(JSON.stringify(system)).toContain("Current cart:");
  expect(JSON.stringify(system)).toContain(
    "#1 Rain Jacket (Red / M, Acme Outdoor) ×1",
  );
});

test("a fresh chat with a persisted cart injects cart context and allows turn-1 removal", async () => {
  const { send, cart, model } = setup([
    { tool: "removeFromCart", input: { product: 1 } },
    "Removed the mug.",
  ]);
  cart.add("o-mug", 2);

  const parts = await send("Remove the mug from my cart");

  const [system] = model.doStreamCalls[0]?.prompt ?? [];
  expect(JSON.stringify(system)).toContain("#1 Mug (White, Nordic Gear) ×2");
  expect(parts[0]).toMatchObject({
    type: "tool-removeFromCart",
    state: "output-available",
    output: { action: "Removed Mug (White, Nordic Gear)." },
  });
  expect(cart.items()).toEqual([]);
});

test("a fresh chat with an out-of-stock item names it in context and lets the model remove it", async () => {
  const { send, cart, model } = setup(
    [
      { tool: "removeFromCart", input: { product: 1 } },
      "Removed the sold-out item.",
    ],
    [jacket, mug, soldOut],
  );
  cart.add("o-gone", 1);

  await send("Remove the unavailable item");

  const [system] = model.doStreamCalls[0]?.prompt ?? [];
  expect(JSON.stringify(system)).toContain("#1 Gone (One)");
  expect(JSON.stringify(system)).not.toContain("o-gone");
  expect(cart.items()).toEqual([]);
});

test("numbers keep counting over the chat and a product found again keeps its number", async () => {
  const { send, cart } = setup([
    search,
    { tool: "searchProducts", input: { query: "mug" } },
    { tool: "searchProducts", input: { query: "jacket again" } },
    "Done.",
  ]);

  const parts = await send("Look for several things");

  const numbers = parts.flatMap((part) =>
    part.type === "tool-searchProducts" &&
    part.state === "output-available" &&
    "products" in part.output
      ? [part.output.products.map(({ product }) => product)]
      : [],
  );
  expect(numbers).toEqual([
    [1, 2],
    [1, 2],
    [1, 2],
  ]);
  expect(cart.items()).toEqual([]);
});

test("a wrong request is a tool output with an error, and the model can try again", async () => {
  const { send, cart } = setup([
    search,
    { tool: "addToCart", input: { product: 9, quantity: 1 } },
    { tool: "addToCart", input: { product: 1, quantity: 1 } },
    {
      tool: "addToCart",
      input: { product: 1, variant: "green", quantity: 1 },
    },
    {
      tool: "addToCart",
      input: {
        product: 1,
        variant: "Navy / M",
        vendor: "Zalando",
        quantity: 1,
      },
    },
    {
      tool: "addToCart",
      input: { product: 1, variant: "Navy / L", quantity: 1 },
    },
    {
      tool: "addToCart",
      input: { product: 1, variant: "Navy / M", vendor: "acme", quantity: 1 },
    },
    { tool: "addToCart", input: { product: 2, quantity: 1 } },
    "Added the mug.",
  ]);

  const parts = await send("Add things");

  const outputs = parts.flatMap((part) =>
    part.type === "tool-addToCart" && part.state === "output-available"
      ? [part.output]
      : [],
  );
  expect(
    outputs.map((output) => ("error" in output ? output.error : "ok")),
  ).toEqual([
    "No product 9. Known: 1–2.",
    'Which variant of Rain Jacket? Variants: "Navy / M", "Red / M".',
    'Rain Jacket has no variant "green". Variants: "Navy / M", "Red / M".',
    'Navy / M is not sold by "Zalando". Vendors: "Acme Outdoor", "Nordic Gear", "Acme".',
    "Rain Jacket (Navy / L) is sold out.",
    'Navy / M is sold out at "Acme".',
    "ok",
  ]);
  expect(parts.at(-1)).toMatchObject({ type: "text", text: "Added the mug." });
  expect(cart.items()).toEqual([{ offerId: "o-mug", quantity: 1 }]);
});

test("the model can add, reduce, view, remove, and clear the cart", async () => {
  const { send, cart, validate } = setup([
    search,
    { tool: "addToCart", input: { product: 2, quantity: 3 } },
    { tool: "removeFromCart", input: { product: 2, quantity: 1 } },
    { tool: "viewCart", input: {} },
    { tool: "clearCart", input: {} },
    "Cleared.",
  ]);

  const parts = await send("Mug games");

  const carts = parts.flatMap((part) =>
    (part.type === "tool-addToCart" ||
      part.type === "tool-removeFromCart" ||
      part.type === "tool-viewCart" ||
      part.type === "tool-clearCart") &&
    part.state === "output-available"
      ? [part.output]
      : [],
  );
  expect(carts).toMatchObject([
    { shipments: [{ items: [{ quantity: 3 }] }] },
    {
      shipments: [{ items: [{ quantity: 2 }] }],
      totals: { items: 2400 },
    },
    { shipments: [{ items: [{ quantity: 2 }] }] },
    {
      action: "Cleared the cart.",
      shipments: [],
      totals: { items: 0 },
    },
  ]);
  expect(cart.items()).toEqual([]);
  // clearCart made 0 network calls: addToCart (1) + removeFromCart (2: quote + view) + viewCart (1) = 4
  expect(validate).toHaveBeenCalledTimes(4);
});

test("a call with a wrong input type is a tool error and the loop goes on", async () => {
  const { send } = setup([
    { tool: "addToCart", input: { product: "seven", quantity: -1 } },
    { tool: "searchProducts", input: { query: "jacket", maxPriceEur: 0 } },
    "Sorry, which product?",
  ]);

  const parts = await send("Add it");

  expect(parts[0]).toMatchObject({
    type: "tool-addToCart",
    state: "output-error",
  });
  expect(parts[1]).toMatchObject({
    type: "tool-searchProducts",
    state: "output-error",
  });
  expect(parts.at(-1)).toMatchObject({ type: "text" });
});

test("reset starts the numbers over", async () => {
  const { send, shop, answer } = setup([
    search,
    "ok",
    { tool: "searchProducts", input: { query: "mug" } },
    "ok again",
  ]);
  await send("one");
  shop.reset();
  answer([mug]);

  const parts = await send("two");

  expect(parts[0]).toMatchObject({
    output: { products: [{ product: 1, name: "Mug" }] },
  });
});

test("the model keeps a compact search and cart result in history while the chat keeps full outputs", async () => {
  const { send, model } = setup([
    search,
    { tool: "addToCart", input: { product: 2, quantity: 1 } },
    "Added.",
    "Sure.",
  ]);

  const parts = await send("Show me a rain jacket and add the mug");
  await send("Thanks");

  expect(JSON.stringify(parts[0])).toContain('"tags"');
  expect(JSON.stringify(parts[1])).toContain('"shippingAndPackageTax"');
  const history = JSON.stringify(model.doStreamCalls.at(-1)?.prompt);
  expect(history).toContain("Rain Jacket");
  expect(history).not.toContain("tags");
  expect(history).not.toContain("color");
  expect(history).toContain("#2 Mug (White, Nordic Gear) ×1 = €12.00");
  expect(history).not.toContain("shippingAndPackageTax");
});

test("the model can compare found products by number and keeps a compact comparison", async () => {
  const { send, model } = setup([
    search,
    { tool: "compareProducts", input: { products: [2, 1] } },
    "Both are in the comparison.",
    "Sure.",
  ]);

  const parts = await send("Compare 2 and 1");
  await send("Thanks");

  expect(parts.map(({ type }) => type)).toEqual([
    "tool-searchProducts",
    "tool-compareProducts",
    "text",
  ]);
  expect(parts[1]).toMatchObject({
    state: "output-available",
    output: {
      products: [
        { product: 2, name: "Mug", variants: [{ offers: [{ id: "o-mug" }] }] },
        { product: 1, name: "Rain Jacket" },
      ],
    },
  });
  const history = JSON.stringify(model.doStreamCalls.at(-1)?.prompt);
  expect(history).toContain('"cheapestProduct":"#2"');
  expect(history).not.toContain("o-mug");
});

test("a comparison of unknown or repeated numbers is a tool output with an error the model can read", async () => {
  const { send } = setup([
    search,
    { tool: "compareProducts", input: { products: [1, 7] } },
    { tool: "compareProducts", input: { products: [1, 1] } },
    "Sorry.",
  ]);

  const parts = await send("Compare 1 and 7");

  expect(parts[1]).toMatchObject({
    output: { error: "No product 7. Known: 1–2." },
  });
  expect(parts[2]).toMatchObject({
    output: {
      error: "Product 1 named more than once. Name each product once.",
    },
  });
});

test("the model can read the final price of the cart before it answers", async () => {
  const { send } = setup([
    search,
    { tool: "addToCart", input: { product: 2, quantity: 1 } },
    { tool: "viewCart", input: {} },
    "Your total is €16.90.",
  ]);

  const parts = await send("What does my order cost?");

  expect(parts.map(({ type }) => type)).toEqual([
    "tool-searchProducts",
    "tool-addToCart",
    "tool-viewCart",
    "text",
  ]);
  expect(parts[2]).toMatchObject({
    state: "output-available",
    output: { valid: true, totals: { grand: 1690 } },
  });
});

test("the model can list categories without category ids leaking into the prompt", async () => {
  const { send, prompt } = setup([
    { tool: "listCategories", input: {} },
    "We sell Books, Kitchen, and Outdoor items.",
  ]);

  const parts = await send("What do you sell?");

  expect(parts.map(({ type }) => type)).toEqual([
    "tool-listCategories",
    "text",
  ]);
  expect(parts[0]).toMatchObject({
    state: "output-available",
    output: {
      categories: [
        { name: "Books", description: "Textbooks and technical guides" },
        {
          name: "Kitchen",
          description: "Mugs, bottles, and everyday tableware",
        },
        {
          name: "Outdoor",
          description: "Weatherproof gear and clothing for outside",
        },
      ],
    },
  });
  expect(parts[1]).toMatchObject({
    text: "We sell Books, Kitchen, and Outdoor items.",
  });
  const history = prompt();
  expect(history).toContain("Books");
  expect(history).toContain("Outdoor");
  for (const { id } of categories) expect(history).not.toContain(id);
});
