# Shopping agent

The chat runs a language model in the browser and lets it call shop tools with
the AI SDK. Which model and engine (WebLLM, wllama, Transformers.js) runs is
the user's choice; see the [chat page](chat.md). The agent gives the model no
help: no router, no examples, no rewriting of its arguments, and no fixed
replies. The model reads the whole chat, calls tools as often as it needs, and
writes the answer itself.

## One message

1. `useChat` sends the whole history through the `DirectChatTransport`.
2. Before each turn, `ToolLoopAgent`'s `prepareCall` adds a short fixed system
   prompt: the model is the assistant of an English web shop, uses the seven
   tools to browse categories, search, compare products by number, and manage
   the cart, prices are in euros, products are referred to by their number
   `#n`, and search understands meaning, so a vague wish is searched in the
   user's own words. Found and compared products are shown as cards, so the
   model must not repeat them and ends with one short friendly sentence
   suggesting a next step or offering more help. `prepareCall`
   always appends a compact live `Current cart:` block (`Current cart: empty.`
   when empty, or the current item lines and issues without totals/shipping —
   quoting once or reusing the TanStack Query cache and assigning `#n` numbers
   to persisted items — so `viewCart` is still used when checking final prices,
   shipping, and delivery). All seven tools are always available. Earlier tool
   calls and results are part of the history.
3. The model calls a tool, for example
   `searchProducts({ query: "rain jacket", maxPriceEur: 150 })`.
4. The shop action runs and returns a result, which goes back to the model.
5. The loop continues, for example with
   `addToCart({ product: 7, variant: "M", quantity: 1 })`.
6. When the model answers without a tool call, the loop ends. The agent keeps
   the default stop condition of the AI SDK (20 steps) as a guard against a
   runaway loop. It sets no output limit, no temperature, and no provider
   option for thinking; the thinking switch of the chat decides (see
   [chat page](chat.md)).
7. The chat shows the reasoning, one foldable line per tool call, product cards
   under each search, a comparison card under each comparison, and the model's text.

## References

- **Product**: a number that keeps counting through the chat, is never reused,
  and stays the same when a product is found again (`src/catalog/numbers.ts`). The registry
  lives in `CartProvider` and notifies subscribers when numbers are assigned or
  reset, so cart sheet badges stay in sync. "New chat" resets it; the cart is
  kept, and its products get numbers again when `prepareCall` or `viewCart`
  reads the cart. The registry also keeps the latest data fetched for each
  number.
- **Variant**: its name or attribute values, in any case and order ("Navy / M",
  "M navy", "M"). Omitted: the only variant that can be bought, or the single
  cart line of that product. An unknown or ambiguous variant is an error that
  lists the variant names.
- **Offer**: part of a vendor name, in any case (an exact vendor name wins over
  a substring). Omitted: the cheapest offer in stock, or the single cart line of
  that variant. An unknown vendor is an error that lists the vendors of the
  variant; a sold-out offer is an error that names the variant and vendor.
- **Cart line**: `removeFromCart` matches lines of the product in the quoted
  cart (including known-offer issues such as out-of-stock items). Omitting
  `quantity` removes the entire line; omitting `variant`, `vendor`, and
  `quantity` removes every cart line of that product. If `quantity` is given
  (or a named filter is still ambiguous) and several lines match, an error lists
  the matching lines.
- **Unknown number**: an error such as `No product 12. Known: 1–10.` (or a hint
  to call `viewCart` when the cart already has items in a fresh chat).

The cart and `cart.validate` keep real offer UUIDs; the model sees only numbers
and names.

## Tools

| Tool              | Input                                                              | Returns                                            |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| `listCategories`  | none                                                               | `{ categories }` sorted by name, or `{ error }`    |
| `searchProducts`  | `query`, optional `minPriceEur`, `maxPriceEur` (> 0)               | `{ products }` with up to 5 products               |
| `compareProducts` | `products`: 2–4 product numbers                                    | `{ products }` of the catalog data, or `{ error }` |
| `addToCart`       | `product`, optional `variant`, `vendor`, `quantity` (default 1)    | `{ action, ...cartView }`, or `{ error }`          |
| `removeFromCart`  | `product`, optional `variant`, `vendor`, `quantity` (omit = whole) | `{ action, ...cartView }`, or `{ error }`          |
| `clearCart`       | none                                                               | `{ action, ...emptyCartView }` (0 server RPC)      |
| `viewCart`        | none                                                               | The quoted cart, or `{ error }`                    |

`addToCart` adds `quantity` onto what is already in the cart; `removeFromCart`
subtracts `quantity` (or removes the entire line when omitted). A resulting
total above the stock rule is not lowered but refused with
`{ error: "Only 10 of Rain Jacket (Navy / M) available." }`; the rule is
`maxQuantity` in `src/cart/stock.ts` (no stock 0, few left 10, otherwise 9999),
the same one `cart.validate` applies. An offer without stock cannot be added. A
wrong request is returned as tool output `{ error: "…" }`, not thrown, so the
model reads it and can retry or ask the user.

A search embeds the query for the semantic search of `products.list` (a text
search when the embedding model fails), fetches up to 5 products, and keeps
those with an offer inside the price range (including out-of-stock offers,
variants, and products). Products come back nested like the tRPC result, with
product numbers, vendor names, structured numeric values (integer euro cents and
`{ min, max }` delivery days), and offer ids for UI buttons; all variants and
all offers are kept, sorted cheapest first:

```json
{
  "product": 7,
  "name": "…",
  "brand": "…",
  "description": "…",
  "tags": [],
  "attributes": {},
  "variants": [
    {
      "name": "Navy / M",
      "attributes": { "size": "M", "color": "navy" },
      "offers": [
        {
          "id": "…",
          "vendor": "Acme Outdoor",
          "price": 12990,
          "shippingCost": 490,
          "freeShippingThreshold": 15000,
          "deliveryDays": { "min": 2, "max": 4 },
          "stock": "LITTLE"
        }
      ]
    }
  ]
}
```

A price range limits what is shown: offers outside it are left out. `addToCart`
still resolves the variant and vendor against all offers in stock (refusing
out-of-stock variants or offers), so a card of an earlier search or "add EU 44
anyway" works; the range of the latest search only decides which offer is taken
when no vendor is named (an offer inside the range, else the cheapest in stock).
A search with a lowest price above the highest, or with a failing request,
returns `{ error }`.

`compareProducts` takes 2 to 4 product numbers and returns `{ products }`: the
product views the cards showed, that is the data of the latest search that
found each product, within the price range of that search, with all its
variants and the offers inside the range. It uses the data the chat already
fetched for each number, not the model's memory, and makes no request. A wrong
request is an `{ error }` the model can read: fewer than 2 or more than 4
numbers, a number named twice, an unknown number (as for the other tools), or a
product known only from the cart (a fresh chat), which the model must find with
`searchProducts` first. The chat derives the comparison from the views with
`comparisonOf` (`src/agent/views/compare.ts`):

- **One offer per product**: the cheapest offer in stock of each product (the
  faster one on equal prices). Its price, vendor, shipping, and delivery time
  are shown together, so no combination appears that no offer has. The stock
  level and the number of variants in stock count all offers.
- **Attributes**: a product shows its own value for an attribute, else the
  distinct values of its variants in a fixed order, whatever order they came in
  (sizes as on the cards, `S, M, L, XL`; storage by amount, `256GB, 1TB`;
  others by name). Up to 5 values are shown, more are cut after 4 with
  `+N more`. What all products have with the same full list is said once; the
  others get a row each, with "—" for a product without the attribute.
- **Cheapest and fastest**: the lowest price of those offers; the fastest is the
  earliest latest day, then the earliest first day. A tie names every tied
  product. With fewer than two products that have an offer in stock nothing is
  cheapest or fastest. "Fastest" compares the cheapest offers only, so another
  vendor may deliver a product faster; the card and the model output say so.

The comparison card of the chat shows it (see [chat page](chat.md)).

The cart that `viewCart` and the cart mutation tools return (and that the UI
tool-call trace displays) is the full `cart.validate` quote of the cart (no
voucher), with product numbers and structured numeric values:
`{ valid, shipments, totals, deliveryDays, packageCount, issues }` (plus
`action` for mutations), where `totals` is
`{ items, shippingAndPackageTax, grand }` in cents (the shipments list their
package tax separately, but it is already inside that total): one entry per
shipment with the vendor name, its items (product number, name, variant, unit
price, quantity, total), subtotal, `shippingCost`, what is still missing to free
shipping (`freeShippingMissing`), `packageTax` when it is not zero, and
`deliveryDays` (`{ min, max }`). Issues name the product (`#4 Mug (White)`)
instead of the offer id using the server's issue metadata (even when the item is
absent from `shipments`). An empty cart gives an empty quote without a request;
a failing request is returned as `{ error: "The cart could not be calculated: ..." }`.
There is no `checkout` tool: the model always sees the final price. The history
sent back to the model formats these structured views once into a compact
representation (`modelCartOutput`; see [Context size](#context-size)).

## Cart

The cart lives in a per-provider Zustand store (`src/cart/store.ts`) of just
`{ offerId, quantity }` items, and the shop and UI use it through
`CartControls` (`items()`, `add`, `remove`, `setQuantity`, `clear`), which
never change. `add` sums positive integer quantities onto the same offer
(case-insensitively); `setQuantity` upserts an offer and removes it below 1.
The store does not cap a quantity: the server reports `OUT_OF_STOCK`, and
`maxQuantity` in `src/cart/stock.ts` (0 for "NO", 10 for "LITTLE", 9999
otherwise) is the rule that `cart.validate` applies and returns as
`maxQuantity` of every item.

`src/cart/quote.ts` defines the shared `cartQuoteKey`, `cartQuoteOptions`,
`emptyQuote`, and `cartLines` helpers. `shop.quote()` sends the items to
`cart.validate` and writes the response into TanStack Query under
`cartQuoteKey(items)`, so `CartSheet` and `shop.cartSummary()` share the same
cache without duplicate requests. `cartLines(quote)` combines quoted shipment
items and known-offer issues directly from the quote (using each issue's
metadata and requested `quantity`), so out-of-stock items can be identified and
removed even in a fresh chat or after a page reload.

- **Persistence.** The items are written to the local storage key
  `webshop.cart` as `{ state: { items }, version: 2 }`. The store reads them with
  `persist.rehydrate()` in an effect after the first render, so the server and
  the first render show an empty cart. Blocked or full storage is ignored; the
  cart then lives only in memory. A stored cart of version 1 (line snapshots) or
  with a wrong shape is ignored, garbage items are dropped, and duplicate offer
  ids are merged case-insensitively on rehydration.
- **Freshness.** Nothing is stored but ids and quantities. The cart sheet quotes
  the cart through `cart.validate` whenever it is open and the items change (see
  [Chat](chat.md#conversation-and-cart)); out-of-stock and unknown offers
  appear as issues.

## Context size

The whole history goes to the model, and a small model has a small context
(wllama: 8k tokens). A full search result takes 2–3.5k tokens, so
`searchProducts` has a `toModelOutput` (`modelSearchOutput` in
`src/agent/views/model-format.ts`): the chat and its cards keep the structured result, while the
history holds a shorter formatted view (without leaking offer ids). It drops the
tags, drops variant attributes that repeat the variant name ("size: M" in
"Navy / M"), writes each offer as one short text (vendor, formatted price,
shipping only when it costs something, delivery days, "few left" or "out of
stock"), lists identical offers once, and merges variants with the same
attributes and offers into one entry with `names`. Attributes that every variant
has (for example `color` and `gender` of a shoe) are said once for the product,
unless the product has that key with another value; then it stays on the
variants.

`compareProducts` has a `toModelOutput` too (`modelCompareOutput`): per product
the number, name, brand, one `cheapestOffer` (`vendor`, `price`, `shipping`,
`delivery`, all of the cheapest in-stock offer), a stock text
(`2 of 3 variants in stock`, plus `few left`), and only the differing
attributes; what all share is said once in `shared`. `cheapestProduct` and
`fastestProduct` read `#2` or, on a tie, `tie: #1, #2`, and are left out
without two products to compare. A `note` ends the output: the user already
sees the comparison as a card, so the model must not repeat, list, or tabulate
it and answers in one short sentence, and the two products named compare each
product's cheapest offer. The instruction sits in the tool output and in the
tool description, so the system prompt stays short. Four products with seven
variants each take about 1,500 characters (full result: 12,000; bound in
`test/unit/agent/compare.test.ts` at 1,600).

Similarly, every cart tool (`addToCart`, `removeFromCart`, `clearCart`,
`viewCart`) uses `modelCartOutput` as its `toModelOutput`: the UI trace keeps
the structured `CartView`, while the model history formats it once into a
compact object with `action`, short line strings (`#1 Mug (White, Nordic Gear) ×2 = €24.00`),
per-shipment shipping/tax/delivery lines (`Nordic Gear: shipping €2.95 (free in €15.00), package tax €3.00, 1–2 days`),
`totals`, `delivery`, and `issues`.

Measured on the seeded catalog: the model's view of a product has about 617
characters on average (at most 1,184), and the five largest products together
5,693 characters (about 1.6k tokens). `test/unit/agent/views.test.ts` bounds the size with fixtures built
like the seed:

| Case                                                          | Full result | Model view            |
| ------------------------------------------------------------- | ----------- | --------------------- |
| 5 products, 6 variants, 3 offers, same offers per variant     | 15,769      | 3,074 (< 3,300)       |
| 5 products, 6 variants, 3 offers, every variant its own price | 15,769      | 8,759 (< 9,500)       |
| 1 shoe, 7 sizes, 2 offers each, shared color and gender       | -           | about 1,470 (< 1,700) |

At about 3.5 characters per token even the worst case stays below 2,700 tokens
per search, so several searches fit into an 8k context.

## UI actions

The buttons of the product cards (Add) call `shop.addOffer(offerId)`
synchronously, which looks up the offer locally in the product number registry
(zero `vendors.list` and zero `cart.validate` calls) and mutates the cart store
directly. The buttons of the cart sheet (more, fewer, remove, clear cart) mutate
the cart store directly through `CartControls`. No synthetic tool calls are
injected into the chat history; instead, `prepareCall` reads the live cart
before the next model turn and injects the current `Current cart:` summary into
the system instructions.

## Thinking

The thinking switch of the chat, applied by the model setup in
`models/session.ts`, decides whether the model thinks. The think block is split
off into reasoning parts and shown in the chat.

## Files

| File                        | What lives there                                                              |
| --------------------------- | ----------------------------------------------------------------------------- |
| `agent.ts`                  | `prepareCall`, `ToolLoopAgent`, `ShopMessage`                                 |
| `system-prompt.ts`          | The system prompt                                                             |
| `shop/index.ts`             | The shop actions: categories, search, add, remove, clear, view, `cartSummary` |
| `shop/types.ts`             | Input and output types of the shop actions                                    |
| `shop/errors.ts`            | Error messages the model reads: stock, ambiguous line, unknown product        |
| `shop/match.ts`             | Matching cart lines and offers by variant and vendor                          |
| `shop/resolve.ts`           | Price filtering and variant/offer resolution                                  |
| `shop/search.ts`            | Product search: price limits, semantic input, numbering                       |
| `views/types.ts`            | Structured product, category, and cart view types and runtime guards          |
| `views/compare.ts`          | `comparisonOf`: cheapest offer, fastest, shared and differing attributes      |
| `views/attributes.ts`       | `attributeText`, `sharedAttributes`, `sortedValues`, `sortVariants` (sizes)   |
| `views/mappers.ts`          | Mappers from catalog and cart responses to structured agent views             |
| `views/model-format.ts`     | Compact formatted tool outputs and live cart context for the model            |
| `views/index.ts`            | Re-exports of view types, mappers, and model formatters                       |
| `tools/list-categories.ts`  | The `listCategories` tool: schema, description, shop call                     |
| `tools/search-products.ts`  | The `searchProducts` tool: schema, description, shop call                     |
| `tools/compare-products.ts` | The `compareProducts` tool                                                    |
| `tools/add-to-cart.ts`      | The `addToCart` tool                                                          |
| `tools/remove-from-cart.ts` | The `removeFromCart` tool                                                     |
| `tools/clear-cart.ts`       | The `clearCart` tool                                                          |
| `tools/view-cart.ts`        | The `viewCart` tool                                                           |
| `tools/index.ts`            | `createShopTools`, which assembles the seven tools                            |

Shared catalog types (`src/catalog/types.ts`) and the reactive product number
registry (`src/catalog/numbers.ts`) live in `src/catalog/`; the cart store,
quote query helpers, stock rule, and cart types live in `src/cart/`; the
provider and sheet UI live in `src/components/cart/`; product cards and variant
UI live in `src/components/product/`; shared currency and delivery formatters
live in `src/lib/format.ts`.

## Tests

`test/unit/agent/` runs the agent with a scripted model and tests the shop
actions and views directly (`test/unit/catalog/numbers.test.ts` tests the
product number registry). `test/e2e/` replays a chat with
the real model in Chrome (`pnpm test:prompts`); it clears `webshop.cart` before
each test, checks that a fitting tool call happened and the final cart, and
allows extra tool calls. See the [test plan](testing.md). The e2e driver reads
each call from the `data-call` attribute of the `tool-call` element.
