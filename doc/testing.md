# Agentic webshop test plan

## Suites

| Suite                 | What it tests                                                                                                          | How                                                                | CI                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------- |
| Unit                  | Cart calculation, product numbers, the shop actions (search, compare, cart) and views of the agent, and the cart sheet | Vitest with fixed inputs and a fixed clock                         | Required on PRs             |
| API contract          | Health and input errors                                                                                                | Call the tRPC HTTP handler with Web Requests, without a database   | Required on PRs             |
| Database integration  | Catalog queries, seeded data rules, cart totals, vouchers                                                              | Call the API against a prepared PostgreSQL                         | Required on PRs             |
| Semantic search       | Ranking for seasonal, synonym, typo, German, and brand queries                                                         | Rank the embedded catalog with the real embedding model            | Required on PRs             |
| Agent orchestration   | Multi-step tool loop, full history, references, the cart quote, and errors                                             | Run the agent with a scripted model (AI SDK `MockLanguageModelV4`) | Required on PRs             |
| Real-model evaluation | Tool choice and answers grounded in fixture data                                                                       | Run fixed prompts against a pinned model at temperature 0          | Optional, manual or nightly |
| React components      | Search and cart controls and their loading, empty, and error states                                                    | Render in isolation with Vitest, jsdom, and Testing Library        | Required once built         |
| Browser end to end    | Search, compare offers, and validate a cart                                                                            | Run Playwright against the production build and a seeded database  | Required once built         |

## Running the tests

```sh
pnpm test                         # all suites
pnpm test test/unit test/api      # without a database
```

The unit and API suites need no database. The integration suites, including
semantic search, run when `TEST_DATABASE_URL` is set and are skipped otherwise.
Set it to a database prepared with `pnpm db:migrate`, `pnpm db:seed`, and
`pnpm db:embed` (see the [development guide](development.md#database-workflow)).

## Cart tests

`test/unit/cart/` covers the cart without a browser. `cart-store.test.ts` tests
add, merge, upsert set quantity, remove, clear, and persistence with an injected
in-memory storage (`memoryStorage` in `test/support/`): only offer ids and
quantities are written under one key as version 2, they come back after
`rehydrate()` with duplicate offer ids merged case-insensitively, and the
snapshots of version 1, a wrong shape, a throwing storage, and a missing
`window` leave a working cart. `stock.test.ts` checks that `maxQuantity` and the
server's `validateCart` agree at the cap and that `freeShippingMissing` names
what the free shipping threshold still needs. `test/unit/server/cart/validate.test.ts` also covers
`vendorName`, `maxQuantity`, requested `quantity` on item issues,
case-insensitive offer matching, and duplicate offer merging. `quote.test.ts`
tests `cartLines(quote)` directly. The shop tests run the real `validateCart`
over the offers of the
fake catalog (`test/support/fake-catalog.ts`), so the quote the cart shows is
the quote the server gives. `test/unit/components/cart/cart-sheet.test.tsx` mocks
`cart.validate` the same way and covers the loading state, the shipment groups
and the hint, the totals, the stepper capped by `maxQuantity` (which waits along
with remove buttons while a new quote loads), readable issue rows, the error
alert with Retry, Clear cart, reactive `#n` product badges, no request for an
empty cart, and the stored cart. Every test gives the provider its own storage,
so none leaks into another.

## Database integration tests

`test/integration/` only reads the prepared database. No test migrates, seeds,
or embeds, so many runs and test files share one database, and the role needs no
permission to create databases. Before the first test, a check in
`test/support/` stops with `TEST_DATABASE_URL is not prepared` if migrations,
products, or embeddings are missing. `seed.test.ts` asserts the rules of the
seeded data, such as which vendor sells which category, shipping, delivery days,
prices, and tags.

## Semantic search tests

`test/integration/semantic-search.test.ts` calls `products.list` through the
tRPC handler. It reads the stored product embeddings and embeds only the query,
using the real `Xenova/multilingual-e5-small` model. The first run downloads the
model (about 118 MB), as does CI with a cold cache. The suite takes about
12 seconds with a warm cache. `SEMANTIC_VERBOSE=1` prints the ten best products
per query.

The cases are tables in [`semantic-cases.ts`](../test/support/semantic-cases.ts),
grouped by what a model can get wrong: seasonal queries without product words
("summer outfit"), synonyms, typos, German, negation, numbers, ambiguous words,
brands, intent, odd input, pagination, and a literal `q` with filters. Products
are described by name, category, brand, or tag, never by ID.

- **Assert ranks, never scores.** Search has no similarity threshold, so every
  query returns the whole catalog. A case checks that a product is in the top K,
  absent from it, or ahead of another group. Scores differ between CPUs.
- **Leave room.** Where the catalog has few matches, `K` is one rank wider than
  the model needs today, so that CPU differences do not fail the suite.
- **Known gaps.** A case with `gap` is a limit of the model, such as negation
  ("not waterproof") or price words ("cheap"). It runs under `it.fails`, so it
  passes while the model is wrong. When a change fixes it, Vitest reports
  "Expect test to fail". Then remove the `gap`.

## Browser prompts

`test/e2e/` replays a chat in Google Chrome with the real chat model (the
default of the model selector, or the choice saved in the test profile) and the
embedding model, checks the tool calls, and needs WebGPU and a database prepared by
`pnpm db:migrate`, `pnpm db:seed` and `pnpm db:embed`. It prints how many turns
used the right tool and arguments. Run it with `pnpm test:prompts`, or
`pnpm test:prompts:ui` for the Playwright UI. It does not run in CI.
