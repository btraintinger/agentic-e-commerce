# tRPC API

The public endpoint is `/api/trpc`. TypeScript consumers use the exported
[`AppRouter`](../src/server/api/root.ts) type and configure their tRPC client
with SuperJSON. An external frontend can call the endpoint from its server.

## Procedures

| Procedure             | Behavior                                                                     | Former REST operation          |
| --------------------- | ---------------------------------------------------------------------------- | ------------------------------ |
| `health.check`        | Returns `{ status: "ok" }`.                                                  | `GET /health`                  |
| `categories.list`     | Lists categories.                                                            | `GET /categories`              |
| `categories.products` | Lists products for a category ID.                                            | `GET /categories/:id/products` |
| `products.list`       | Filters by `category`, `q`, `minPrice`, `maxPrice`, and ranks by `semantic`. | `GET /products`                |
| `products.byId`       | Returns the product, variants, and offers.                                   | `GET /products/:id`            |
| `vendors.list`        | Lists vendors.                                                               | `GET /vendors`                 |
| `vendors.byId`        | Returns the vendor.                                                          | `GET /vendors/:id`             |
| `warehouses.list`     | Lists warehouses.                                                            | `GET /warehouses`              |
| `cart.validate`       | Validates cart items and calculates shipments and totals.                    | `POST /validate`               |

## Catalog rules

- Search matches substrings in names, descriptions, brands, and tags without
  regard to case.
- A product matches a price range when one offer satisfies both bounds. All
  money values use integer euro cents. `products.list` rejects a `minPrice`
  above `maxPrice` with `BAD_REQUEST`; equal bounds and a single bound are valid.
  Each offer in `products.list`, `products.byId`, and `categories.products`
  includes `vendorName`, and offers within each variant are ordered by `price`
  ascending (tie-broken by `id`).
- Read UUIDs from the catalog for product, vendor, category, and offer lookups.
  `products.byId`, `vendors.byId`, and `categories.products` return tRPC
  `NOT_FOUND` for unknown IDs. Every ID input, including the
  `products.list` `category` filter, must be a UUID. A malformed value returns
  `BAD_REQUEST`. A `products.list` `category` that is a valid UUID but unknown
  returns `NOT_FOUND`; an existing category without matching products returns `[]`.

## Semantic search

`products.list` accepts an optional `semantic: { profile, embedding }` input.
`profile` is the exact [`embeddingProfile.id`](../src/catalog/embedding-profile.ts)
and `embedding` is a 384-value, unit-normalized vector from that model for the
shopper's text with a `query: ` prefix. The response keeps its shape and orders
products from most to least similar by cosine distance. `category`, `minPrice`,
and `maxPrice` still filter. Products without a stored embedding for the
supplied profile sort last by ID, so before the catalog is indexed the order
is the same as without `semantic`. Send semantic requests in the body through a tRPC
`httpLink({ methodOverride: "POST" })` because a 384-value vector can make the
URL too long.
[Embedding setup](development.md#semantic-search)

`q` is trimmed, and an empty or blank `q` counts as absent. With `semantic`,
`q` no longer filters. Products that contain `q` come first, followed by the
remaining products by similarity.

`limit` (1–100) and `offset` (0–10,000) page any `products.list` result. With
`semantic` the default `limit` is 10, otherwise the list is unpaged. Read the
next page by adding `limit` to `offset` until a response holds fewer than
`limit` products.

## Cart validation

Call `cart.validate` as a mutation with
`{ items: [{ offerId, quantity }], voucherCode? }`. The result includes
issues, shipments, totals, delivery days, and package count.

Valid items are grouped by vendor and warehouse. Shipping can be waived when a
shipment meets a free-shipping threshold. Austrian warehouses add a flat
300-cent package tax per shipment. Voucher codes are checked only during cart
validation and can discount eligible items.

Each shipment carries the `vendorName`. Each shipment item carries its
`maxQuantity`, the most the cart may hold of the offer at its stock level. A
shipment's `freeShippingMissing` is the number of cents still missing to the
lowest free-shipping threshold of its offers; it is 0 when shipping is free and
`null` when no offer has a threshold and shipping costs money. Duplicate
`offerId` entries are merged case-insensitively (summing valid positive
quantities) before stock and total calculations. Item issues (`OFFER_NOT_FOUND`,
`INVALID_QUANTITY`, `OUT_OF_STOCK`) include the requested `quantity` (the merged
total for `OUT_OF_STOCK`), and known-offer issues (`OUT_OF_STOCK`,
`INVALID_QUANTITY`) include optional offer metadata (`productId`, `productName`,
`variantName`, `vendorName`, `maxQuantity`) so clients can display and remove
unavailable items without an extra lookup. The call is not rate-limited, so
clients may quote the cart after every change.
