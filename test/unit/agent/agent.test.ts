import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { DirectChatTransport, readUIMessageStream } from "ai";
import { beforeEach, expect, test, vi } from "vitest";
import { createShoppingAgent, type ShopMessage } from "@/agent/agent";
import {
  correctAddToCart,
  findShownByName,
  shownFor,
  statesNumber,
  statedSize,
  withQuotedGender,
  withStatedNumbers,
  withStatedPrices,
  withStatedSize,
} from "@/agent/corrections";
import { toOptions } from "@/agent/product-options";
import { replies } from "@/agent/replies";
import { routeMessage } from "@/agent/router";
import type { CartLine, CatalogProduct } from "@/agent/types";
import { embeddingProfile } from "@/catalog/embedding-profile";
import { createTestTRPCOptions } from "../../support/trpc-client";

vi.mock("server-only", () => ({}));

const { embedCatalogText } = vi.hoisted(() => ({ embedCatalogText: vi.fn() }));
vi.mock("@/catalog/embed-text", () => ({ embedCatalogText }));

const offer = (id: string, price: number, stock: "NO" | "LITTLE" | "ALOT") => ({
  id,
  vendorId: "v",
  warehouseId: "w",
  price,
  currency: "EUR" as const,
  shippingCost: 0,
  stock,
  deliveryDays: { min: 1, max: 2 },
});

const jacket: CatalogProduct = {
  id: "p1",
  categoryId: "c",
  name: "Rain Jacket",
  description: "",
  tags: [],
  attributes: {},
  variants: [
    {
      id: "v-f",
      sku: "f",
      name: "M / Red",
      attributes: { gender: "female" },
      offers: [offer("o-f", 9000, "ALOT"), offer("o-sold-out", 100, "NO")],
    },
    {
      id: "v-m",
      sku: "m",
      name: "L / Blue",
      attributes: { gender: "male" },
      offers: [offer("o-m", 12000, "LITTLE")],
    },
  ],
};

const embedding = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));

beforeEach(() => {
  embedCatalogText.mockReset().mockResolvedValue(embedding);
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

/** A shop whose model answers with the given tool calls or texts in order. */
function setup(answers: (Call | string)[], products = [jacket]) {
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

  // Adds up the quantity of an offer like the CartProvider does.
  let lines: CartLine[] = [];
  const cart = {
    lines: () => lines,
    add: (line: CartLine) => {
      lines = lines.some(({ offerId }) => offerId === line.offerId)
        ? lines.map((item) =>
            item.offerId === line.offerId
              ? { ...item, quantity: item.quantity + line.quantity }
              : item,
          )
        : [...lines, line];
    },
    remove: (offerId: string) => {
      lines = lines.filter((line) => line.offerId !== offerId);
    },
    setQuantity: (offerId: string, quantity: number) => {
      lines = lines.map((line) =>
        line.offerId === offerId ? { ...line, quantity } : line,
      );
    },
    clear: () => {
      lines = [];
    },
  };

  const { trpc, queryClient } = createTestTRPCOptions();
  const fetchQuery = vi
    .spyOn(queryClient, "fetchQuery")
    .mockResolvedValue(products);
  const shop = createShoppingAgent(model, trpc, queryClient, cart);
  const transport = new DirectChatTransport({ agent: shop.agent });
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

  const searchInput = () => {
    const key: unknown = fetchQuery.mock.calls.at(-1)?.[0].queryKey;
    return (key as [unknown, { input: Record<string, unknown> }])[1].input;
  };
  const prompt = () => JSON.stringify(model.doStreamCalls.at(-1)?.prompt);

  return { shop, model, cart, send, searchInput, prompt };
}

const search: Call = {
  tool: "searchProducts",
  input: { query: "rain jacket", maxPriceEur: 100, gender: null },
};

test("a search sends the query vector and returns numbered options", async () => {
  const { send, searchInput, model } = setup([search]);

  const [part] = await send("rain jacket under 100 euro");

  expect(part).toMatchObject({
    type: "tool-searchProducts",
    state: "output-available",
    output: {
      text: replies.found(1, "rain jacket"),
      options: [{ number: 1, offerId: "o-f", price: 9000 }],
    },
  });
  expect(embedCatalogText).toHaveBeenCalledWith("query", "rain jacket");
  expect(searchInput()).toMatchObject({
    q: "rain jacket",
    maxPrice: 10000,
    semantic: { profile: embeddingProfile.id, embedding },
  });
  expect(model.doStreamCalls).toHaveLength(1);
});

test("a search falls back to text when the embedding model fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  embedCatalogText.mockRejectedValue(new Error("offline"));
  const { send, searchInput } = setup([search]);

  await send("rain jacket");

  expect(searchInput()).not.toHaveProperty("semantic");
});

test("a search without fitting offers says so", async () => {
  const { send } = setup([search], []);
  expect(await send("rain jacket")).toMatchObject([
    { output: { text: replies.noResults("rain jacket") } },
  ]);
});

test("the cart is controlled through tools", async () => {
  const { send, cart } = setup([
    search,
    { tool: "addToCart", input: { number: 1, quantity: 2 } },
    { tool: "setCartQuantity", input: { number: 1, quantity: 5 } },
    { tool: "removeFromCart", input: { number: 1 } },
    { tool: "clearCart", input: {} },
  ]);
  await send("rain jacket");

  await send("2 of number 1");
  expect(cart.lines()).toMatchObject([{ offerId: "o-f", quantity: 2 }]);
  await send("change the quantity of item 1 to 5");
  expect(cart.lines()).toMatchObject([{ quantity: 5 }]);
  await send("remove item 1");
  expect(cart.lines()).toEqual([]);
  expect(await send("empty the cart")).toMatchObject([
    { output: { text: replies.cleared } },
  ]);
});

test("numbers that are not shown or not in the cart change nothing", async () => {
  const { send, cart } = setup([
    { tool: "addToCart", input: { number: 1 } },
    { tool: "removeFromCart", input: { number: 1 } },
    search,
    { tool: "addToCart", input: { number: 9 } },
  ]);

  expect(await send("add 1")).toMatchObject([
    { output: { text: replies.searchFirst } },
  ]);
  expect(await send("remove 1")).toMatchObject([
    { output: { text: replies.cartEmpty } },
  ]);
  await send("rain jacket");
  expect(await send("add 9")).toMatchObject([
    { output: { text: replies.noSuchOption(1) } },
  ]);
  expect(cart.lines()).toEqual([]);
});

test("invalid tool calls are reported and the chat goes on", async () => {
  const { send, cart } = setup([
    { tool: "addToCart", input: { number: "first" } },
    { tool: "unknownTool", input: {} },
    "I can only help with shopping.",
  ]);

  expect(await send("add")).toMatchObject([{ state: "output-error" }]);
  expect(await send("again")).toMatchObject([{ state: "output-error" }]);
  expect(await send("weather?")).toMatchObject([
    { type: "text", text: "I can only help with shopping." },
  ]);
  expect(cart.lines()).toEqual([]);
});

test("the model sees clicked products and only the current message", async () => {
  const { send, shop, prompt } = setup([search, "two", "three"]);
  const [part] = await send("message one");
  const { output } = part as unknown as {
    output: { options: Parameters<typeof shop.addOption>[0][] };
  };
  shop.addOption(output.options[0]);

  await send("message two");
  expect(prompt()).toContain("Cart:\\n1. Rain Jacket (M / Red)");
  await send("message three");
  expect(prompt()).toContain("message three");
  expect(prompt()).not.toContain("message two");
});

test("a new conversation forgets the options but keeps the cart", async () => {
  const { send, shop, cart } = setup([
    search,
    { tool: "addToCart", input: { number: 1 } },
    { tool: "addToCart", input: { number: 1 } },
  ]);
  await send("rain jacket");
  await send("add 1");
  shop.reset();

  expect(await send("add 1")).toMatchObject([
    { output: { text: replies.searchFirst } },
  ]);
  expect(cart.lines()).toHaveLength(1);
});

test("options respect gender, price and stock", () => {
  const ids = (filters: Parameters<typeof toOptions>[1]) =>
    toOptions([jacket], filters).map(({ offerId }) => offerId);

  expect(ids({})).toEqual(["o-f"]);
  expect(ids({ gender: "male" })).toEqual(["o-m"]);
  expect(ids({ minPriceEur: 100 })).toEqual(["o-m"]);
  expect(ids({ maxPriceEur: 50 })).toEqual([]);
});

test("an option number can refer to an earlier search", async () => {
  const { send, cart } = setup([
    search,
    { tool: "searchProducts", input: { query: "t-shirt" } },
    { tool: "addToCart", input: { number: 1, quantity: 1 } },
  ]);
  await send("rain jacket under 100 euro");
  // Only the first search has the price limit that selects this offer.
  await send("a t-shirt over 100 euro");
  await send("Please add number 1 of the rainjackets to the cart");
  expect(cart.lines()).toMatchObject([{ offerId: "o-f", quantity: 1 }]);
});

test("shownFor finds the named search, else the latest list", () => {
  const list = (offerId: string) => [
    { number: 1, productId: "p", offerId, name: "", variantName: "", price: 1 },
  ];
  const session = {
    shown: list("shirt"),
    searches: [
      { query: "rainjacket", options: list("jacket") },
      { query: "T-Shirt", options: list("shirt") },
    ],
  };
  const pick = (message: string) => shownFor(session, message)[0]?.offerId;

  expect(pick("add number 3 of the rainjackets")).toBe("jacket");
  expect(pick("add number 3 of the rain jackets")).toBe("jacket");
  expect(pick("number 1 of the t-shirts")).toBe("shirt");
  expect(pick("add number 1")).toBe("shirt");
  expect(
    shownFor(
      { ...session, searches: [{ query: "rain jacket", options: list("j") }] },
      "number 1 of the jackets",
    )[0]?.offerId,
  ).toBe("j");
});

test("stated numbers and prices replace the model's values", () => {
  expect(
    withStatedNumbers({ number: 2, quantity: 1 }, "Add 2 of number 1"),
  ).toEqual({ number: 1, quantity: 2 });
  expect(
    withStatedNumbers({ number: 1 }, "add number 3 of the rainjackets"),
  ).toEqual({ number: 3 });
  expect(
    withStatedPrices(
      { query: "jacket under 80€", minPriceEur: 80 },
      "jacket under 80€",
    ),
  ).toEqual({ query: "jacket", minPriceEur: undefined, maxPriceEur: 80 });
});

test("clear words select one tool", async () => {
  const cases = {
    "Please add number 3 of the rainjackets to the cart": "addToCart",
    "I need a rainjacket for men under 80€": "searchProducts",
    "Empty my cart": "clearCart",
    "Remove item 1": "removeFromCart",
    "Change the quantity of item 1 to 3": "setCartQuantity",
  };
  for (const [message, tool] of Object.entries(cases))
    expect(await routeMessage(message)).toEqual([tool]);
});

const shirt = (id: string, name: string): CatalogProduct => ({
  ...jacket,
  id,
  name,
  variants: ["S", "M", "L"].map((size) => ({
    id: `${id}-${size}`,
    sku: `${id}-${size}`,
    name: `${size} / Black`,
    attributes: { size, gender: "unisex" },
    offers: [offer(`${id}-o-${size}`, 2000, "ALOT")],
  })),
});
const classic = shirt("classic", "JKU T-Shirt Classic");
const classicBlack = shirt("black", "JKU T-Shirt Classic Black");

test("options respect the size", () => {
  expect(
    toOptions([classic, jacket], { size: "m" }).map(({ offerId }) => offerId),
  ).toEqual(["classic-o-M", "o-f"]);
  expect(toOptions([classic], { size: "XL" })).toEqual([]);
});

test("stated sizes", () => {
  expect(statedSize("I want a T-Shirt Medium Size for women")).toBe("M");
  expect(statedSize("t-shirt in size xl")).toBe("XL");
  expect(statedSize("a T-shirt M please")).toBe("M");
  expect(statedSize("shoes EU 43")).toBe("43");
  expect(statedSize("I need a large monitor")).toBeUndefined();
  expect(statedSize("a t-shirt")).toBeUndefined();
});

test("stated option numbers, quantities and bare prices", () => {
  expect(
    withStatedNumbers(
      { number: 5 },
      "I want number two of the previous search",
    ),
  ).toEqual({ number: 2 });
  expect(
    withStatedPrices(
      { query: "rainjacket", minPriceEur: 100 },
      "I need a rainjacket und 100€ for men",
    ),
  ).toEqual({ query: "rainjacket", minPriceEur: undefined, maxPriceEur: 100 });
  // A price from an older message is dropped.
  expect(
    withStatedPrices({ query: "t-shirt", minPriceEur: 80 }, "two t-shirts"),
  ).toEqual({
    query: "t-shirt",
    minPriceEur: undefined,
    maxPriceEur: undefined,
  });
});

test("findShownByName prefers the full name the message names", () => {
  const searches = [
    { query: "t-shirt", options: toOptions([classicBlack, classic], {}) },
  ];
  const name = (message: string, model?: string) =>
    findShownByName(searches, message, model)?.name;
  expect(name("I want two JKU T-Shirt Classic added to the cart")).toBe(
    "JKU T-Shirt Classic",
  );
  expect(name("add the jku t-shirt classic black")).toBe(
    "JKU T-Shirt Classic Black",
  );
  expect(name("add it", "Classic Black")).toBe("JKU T-Shirt Classic Black");
  expect(name("add a hoodie")).toBeUndefined();
});

test("a product of earlier results can be added by name", async () => {
  const { send, cart } = setup(
    [
      { tool: "searchProducts", input: { query: "t-shirt" } },
      { tool: "searchProducts", input: { query: "rain jacket" } },
      { tool: "addToCart", input: { name: "JKU T-Shirt" } },
    ],
    [classicBlack, classic],
  );
  await send("show me t-shirts");
  await send("show me rain jackets");
  await send("I want two JKU T-Shirt Classic added to the cart");
  expect(cart.lines()).toMatchObject([
    { name: "JKU T-Shirt Classic", quantity: 2 },
  ]);
});

test("an option number can refer to the previous search", () => {
  const list = (offerId: string) => [
    { number: 1, productId: "p", offerId, name: "", variantName: "", price: 1 },
  ];
  const first = { query: "rainjacket", options: list("jacket") };
  const second = { query: "t-shirt", options: list("shirt") };
  const session = { shown: second.options, searches: [first, second] };
  const pick = (message: string, shown = session) =>
    shownFor(shown, message)[0]?.offerId;
  expect(pick("I want number two of the previous search")).toBe("jacket");
  expect(pick("number 1 of the first search")).toBe("jacket");
  // The latest search found nothing, so the list before is the last one.
  expect(pick("number 1 of the last results", { ...session, shown: [] })).toBe(
    "shirt",
  );
});

test("words select the tools of the transcript", async () => {
  const searches = [{ query: "t-shirt", options: toOptions([classic], {}) }];
  expect(
    await routeMessage("I want number two of the previous search", searches),
  ).toEqual(["addToCart"]);
  expect(
    await routeMessage(
      "I want two JKU T-Shirt Classic added to the cart",
      searches,
    ),
  ).toEqual(["addToCart"]);
  expect(
    await routeMessage(
      "I want a T-Shirt Medium Size for women under 80€",
      searches,
    ),
  ).toEqual(["searchProducts"]);
  // A buying word alone is no purchase.
  expect(await routeMessage("I want a hoodie", searches)).toEqual([
    "searchProducts",
  ]);
  expect(await routeMessage("I need trousers", searches)).toEqual([
    "searchProducts",
  ]);
});

test("a quantity the model writes into the number picks no option", async () => {
  const { send, cart } = setup(
    [
      { tool: "searchProducts", input: { query: "t-shirt" } },
      { tool: "addToCart", input: { number: 2, name: "JKU T-Shirt Classic" } },
    ],
    [classicBlack, classic],
  );
  await send("show me t-shirts");
  await send("Add two JKU T-Shirt Classic");
  expect(cart.lines()).toMatchObject([
    { name: "JKU T-Shirt Classic", quantity: 2 },
  ]);
});

test("without a number or a name the user is asked which option", async () => {
  const { send, cart } = setup(
    [
      { tool: "addToCart", input: {} },
      search,
      { tool: "addToCart", input: {} },
      { tool: "addToCart", input: { name: "hoodie" } },
    ],
    [jacket, classic],
  );
  expect(await send("add it")).toMatchObject([
    { output: { text: replies.searchFirst } },
  ]);
  await send("rain jacket");
  expect(await send("add it")).toMatchObject([
    { output: { text: replies.noSuchOption(2) } },
  ]);
  expect(await send("add a hoodie")).toMatchObject([
    { output: { text: replies.notShownBefore } },
  ]);
  expect(cart.lines()).toEqual([]);
});

test("a gender counts only with words of the message that state it", () => {
  const search = (gender: "male" | "female", genderWords?: string) => ({
    query: "t-shirt",
    gender,
    genderWords,
  });
  expect(
    withQuotedGender(search("male", "for men"), "I want a T-Shirt for Men"),
  ).toEqual({ query: "t-shirt", gender: "male" });
  expect(withQuotedGender(search("female"), "I want a summer outfit")).toEqual({
    query: "t-shirt",
    gender: undefined,
  });
  expect(
    withQuotedGender(search("female", "for women"), "I want a summer outfit"),
  ).toEqual({ query: "t-shirt", gender: undefined });
});

test("adding an offer again adds up its quantity", async () => {
  const { send, cart } = setup([
    search,
    { tool: "addToCart", input: { number: 1 } },
    { tool: "addToCart", input: { number: 1, quantity: 2 } },
  ]);
  await send("rain jacket");
  await send("add number 1");
  await send("add 2 of number 1");
  expect(cart.lines()).toMatchObject([{ offerId: "o-f", quantity: 3 }]);
});

test("a question about a shown product is a search", async () => {
  const searches = [{ query: "t-shirt", options: toOptions([classic], {}) }];
  expect(
    await routeMessage("Do you have the JKU T-Shirt Classic in M?", searches),
  ).toEqual(["searchProducts"]);
  expect(await routeMessage("Do you have item 2 in size L?", searches)).toEqual(
    ["searchProducts"],
  );
  expect(await routeMessage("I'll have number 2", searches)).toEqual([
    "addToCart",
  ]);
});

test("the model's option number counts only with a number in the message", async () => {
  const { send, cart } = setup(
    [
      { tool: "searchProducts", input: { query: "t-shirt" } },
      { tool: "addToCart", input: { number: 1, name: "hoodie" } },
      { tool: "addToCart", input: { number: 2 } },
    ],
    [classicBlack, classic],
  );
  await send("show me t-shirts");
  expect(await send("add a hoodie")).toMatchObject([
    { output: { text: replies.notShownBefore } },
  ]);
  // "two" is the quantity, not option 2.
  expect(await send("Add two shirts")).toMatchObject([
    { output: { text: replies.noSuchOption(2) } },
  ]);
  expect(cart.lines()).toEqual([]);

  const add = (input: object, message: string) =>
    correctAddToCart(input, message, []).input;
  expect(add({ number: 4 }, "Add 3 of number 4")).toMatchObject({
    number: 4,
    quantity: 3,
  });
  expect(add({ number: 2 }, "I'll take the second one")).toMatchObject({
    number: 2,
  });
  expect(add({ number: 1 }, "add 1")).toMatchObject({ number: 1 });
});

test("the model's size counts only as a word of the message", () => {
  const size = (message: string, modelSize: string) =>
    withStatedSize({ query: "jacket", size: modelSize }, message).size;
  expect(size("I'm looking for a rain jacket", "M")).toBeUndefined();
  expect(size("a men's jacket", "S")).toBeUndefined();
  expect(size("shoes 43", "43")).toBe("43");
  expect(size("T-shirt M", "M")).toBe("M");
});

test("a quoted gender needs a word that states it", () => {
  expect(
    withQuotedGender(
      { query: "jacket", gender: "female", genderWords: "for" },
      "a jacket for winter",
    ),
  ).toEqual({ query: "jacket", gender: undefined });
  expect(
    withQuotedGender(
      { query: "trousers", gender: "female", genderWords: "for women" },
      "trousers for women",
    ),
  ).toEqual({ query: "trousers", gender: "female" });
});

test("a price range in the wrong order is turned around", () => {
  expect(
    withStatedPrices({ query: "jacket" }, "jacket between 80 and 20 euro"),
  ).toEqual({ query: "jacket", minPriceEur: 20, maxPriceEur: 80 });
});

test("a product name may be in the plural", () => {
  const searches = [
    { query: "t-shirt", options: toOptions([classicBlack, classic], {}) },
  ];
  expect(findShownByName(searches, "add two JKU T-Shirts Classic")?.name).toBe(
    "JKU T-Shirt Classic",
  );
});

test("a single shown option is added without a number", async () => {
  const { send, cart } = setup([
    search,
    { tool: "addToCart", input: {} },
    { tool: "addToCart", input: { number: 1 } },
  ]);
  await send("rain jacket");
  await send("add it");
  await send("add this one");
  expect(cart.lines()).toMatchObject([{ offerId: "o-f", quantity: 2 }]);
});

test("a quantity of one with a product name picks no option", async () => {
  const { send, cart } = setup(
    [
      { tool: "searchProducts", input: { query: "t-shirt" } },
      { tool: "addToCart", input: { number: 1, name: "jacket" } },
      { tool: "addToCart", input: { number: 1, name: "jacket" } },
      { tool: "addToCart", input: { number: 1 } },
    ],
    [classicBlack, classic],
  );
  await send("show me t-shirts");
  for (const message of ["add one jacket", "add 1 jacket"])
    expect(await send(message)).toMatchObject([
      { output: { text: replies.notShownBefore } },
    ]);
  // "one" after "this" is no number.
  expect(await send("add this one")).toMatchObject([
    { output: { text: replies.noSuchOption(2) } },
  ]);
  expect(cart.lines()).toEqual([]);

  const add = (input: object, message: string) =>
    correctAddToCart(input, message, []).input;
  // "I want …" is routed to the search, so only the correction is tested.
  expect(
    add({ number: 1, name: "rain jacket" }, "I want one rain jacket"),
  ).toMatchObject({ number: undefined });
  // Without a name "add 1" is option 1, but "add 2" asks.
  expect(add({ number: 1 }, "add 1")).toMatchObject({ number: 1 });
  expect(add({ number: 2 }, "add 2")).toMatchObject({ number: undefined });
});

test("more words state a gender", () => {
  const gender = (genderWords: string, message: string) =>
    withQuotedGender({ query: "x", gender: "male", genderWords }, message)
      .gender;
  expect(gender("for him", "a gift for him")).toBe("male");
  expect(gender("womens", "a womens jacket")).toBe("male");
  expect(gender("mens", "mens shoes")).toBe("male");
  expect(gender("for guys", "shirts for guys")).toBe("male");
  expect(gender("for my wife", "a jacket for my wife")).toBe("male");
});

test("a purchase with a question is still a purchase", async () => {
  const cases = [
    "I'll take the second one, is there a discount?",
    "Could you add number 2? Is there free shipping?",
    "Is there any way to add number 2 to my cart?",
  ];
  for (const message of cases)
    expect(await routeMessage(message)).toEqual(["addToCart"]);
  expect(await routeMessage("Is there a hoodie under 30 euro?")).toEqual([
    "searchProducts",
  ]);
});

test("a quoted gender must be whole words of the message", () => {
  const gender = (genderWords: string, message: string) =>
    withQuotedGender({ query: "x", gender: "male", genderWords }, message)
      .gender;
  expect(gender("son", "a season jacket")).toBeUndefined();
  expect(gender("son", "Jackson shoes")).toBeUndefined();
  expect(gender("her", "a leather jacket")).toBeUndefined();
  expect(gender("his", "this jacket")).toBeUndefined();
  expect(gender("men", "jacket for women")).toBeUndefined();
  expect(gender("for my son", "a jacket for my son")).toBe("male");
});

test("a single shown option is added only if the message points at it", async () => {
  const { send, cart } = setup(
    [
      search,
      { tool: "addToCart", input: {} },
      { tool: "addToCart", input: { number: 1 } },
    ],
    [classic],
  );
  await send("rain jacket");
  for (const message of ["add a hoodie", "add a hoodie"])
    expect(await send(message)).toMatchObject([
      { output: { text: replies.noSuchOption(1) } },
    ]);
  expect(cart.lines()).toEqual([]);
});

test("one that ends the phrase is a pronoun, else a number", () => {
  for (const message of [
    "add the dark blue one",
    "a red one please",
    "add another one",
    "add this one",
    "the red one.",
    "put one into the cart",
  ])
    expect(statesNumber(message)).toBe(false);
  for (const message of ["add one jacket", "add one piece", "add 2"])
    expect(statesNumber(message)).toBe(true);
});

test("this or that points at an option only before one or at the end", async () => {
  const { send, cart } = setup(
    [
      search,
      ...Array.from({ length: 5 }, () => ({ tool: "addToCart", input: {} })),
    ],
    [classic],
  );
  await send("rain jacket");
  expect(await send("add this hoodie")).toMatchObject([
    { output: { text: replies.noSuchOption(1) } },
  ]);
  expect(cart.lines()).toEqual([]);
  for (const message of [
    "add this",
    "add that to my cart",
    "add this one",
    "add it",
  ])
    await send(message);
  expect(cart.lines()).toMatchObject([{ quantity: 4 }]);
});

test("a typographic apostrophe in a gender quote is the same", () => {
  expect(
    withQuotedGender(
      { query: "shoes", gender: "male", genderWords: "men's" },
      "men’s shoes",
    ).gender,
  ).toBe("male");
});

test("a shared session keeps the shown options for the agent of another model", async () => {
  const { createShopSession } = await import("@/agent/agent");
  const { trpc, queryClient } = createTestTRPCOptions();
  vi.spyOn(queryClient, "fetchQuery").mockResolvedValue([jacket]);
  const cart = {
    lines: () => [],
    add: () => {},
    remove: () => {},
    setQuantity: () => {},
    clear: () => {},
  };
  const session = createShopSession(trpc, queryClient, cart);
  const first = createShoppingAgent(
    new MockLanguageModelV4(),
    trpc,
    queryClient,
    cart,
    session,
  );
  session.shown = toOptions([jacket], {});
  const second = createShoppingAgent(
    new MockLanguageModelV4(),
    trpc,
    queryClient,
    cart,
    session,
  );

  expect(session.shown).toHaveLength(1);
  second.reset();
  expect(session.shown).toHaveLength(0);
  expect(first.agent).not.toBe(second.agent);
});
