# Local development

Follow the [README quick start](../README.md#quick-start) to install
dependencies, start PostgreSQL, and run Next.js. This page covers the database
workflow, the seed data, semantic search, and CI. The in-browser chat has its
[own page](chat.md).

## Configuration

Copy [`.env.example`](../.env.example) to `.env.local` (or `.env`). Next.js, the
Drizzle config, and the scripts read both files. Vitest reads only `.env`,
because Next.js skips `.env.local` in tests, so put `TEST_DATABASE_URL` in
`.env` or export it.

| Variable              | Used by                                          |
| --------------------- | ------------------------------------------------ |
| `DATABASE_URL`        | The Next.js app                                  |
| `DATABASE_URL_DIRECT` | `db:migrate`, `db:seed`, and `db:embed`          |
| `TEST_DATABASE_URL`   | `pnpm test` (a database prepared as shown below) |
| `WEBSHOP_DB_PORT`     | Optional host port of the Compose database       |

Set `WEBSHOP_DB_PORT` (and the ports in the URLs) when 5432 is taken. An
exported variable wins over `.env`.

## Database workflow

```sh
docker compose up -d --wait
pnpm db:migrate   # apply the Drizzle migrations
pnpm db:seed      # upsert the deterministic catalog
pnpm db:embed     # embed every product for semantic search
```

After a schema change, run `pnpm db:generate` and commit the new migration.

The seed only upserts and never deletes. After you change the seed definition or
the embedded text, reset the database (for example `docker compose down -v`) and
run the three commands again.

## Seed data

[`scripts/seed/`](../scripts/seed/) generates the catalog: products with
variants, offers, vendors, warehouses, and vouchers. The generation is
deterministic, and the code comments explain each rule. In short:

- Vendors sell only fitting categories, and only JKU Campus Shop ships from
  Linz. Merchandise is sold by JKU Campus Shop alone.
- Delivery days follow the warehouse, and out-of-stock offers add 7 days.
- Software is digital: no shipping and 0 delivery days.
- JKU Campus Shop ships free. Other vendors charge shipping below a fixed
  threshold.
- Prices above 5.00 euros end in .90.
- A product has at most 5 tags. `budget` and `premium` come from the price
  quartile within the category, feature tags such as `waterproof` only from the
  product's data, and marketing tags are picked deterministically.

## Semantic search

`pnpm db:embed` embeds each product's name, description, brand, category, tags,
and attributes with the local
[multilingual E5 small model](https://huggingface.co/Xenova/multilingual-e5-small)
(about 118 MB, downloaded on the first run) and stores one `vector(384)` per
product.

A caller of `products.list` with `semantic` embeds the query with the same
model and sends the vector. PostgreSQL ranks products by cosine distance, after
literal `q` matches. There is no similarity threshold, so every product is
ranked.
[Embedding code](../src/catalog/embed-text.ts) ·
[Indexing job](../scripts/embed-catalog.ts) ·
[Catalog query](../src/server/catalog/products.ts)

## Checks and tests

```sh
pnpm format:check && pnpm lint && pnpm typecheck
pnpm test
pnpm build && pnpm start
```

`pnpm test` runs the unit tests, and the integration tests when
`TEST_DATABASE_URL` is set. Without it, Vitest skips the integration tests.

The integration tests, including the semantic search tests, only read the
database. They never migrate, seed, or embed, so run the three commands above
against it first. Before the first test, Vitest checks that migrations are
applied and every product has an embedding, and otherwise stops with
`TEST_DATABASE_URL is not prepared`. The tests embed only their queries, so they
need the model on every run. See the [test plan](testing.md) for details.

## CI

[GitHub Actions](../.github/workflows/ci.yml) checks formatting, lint, and types,
prepares the database of its PostgreSQL service, runs `pnpm test`, and builds the
app.

[`scripts/ci/prepare-db.sh`](../scripts/ci/prepare-db.sh) restores a cached
`pg_dump` of the prepared database, or runs the three commands and writes the
dump. The cache key hashes everything that feeds the dump. Bump `v1` in the key
to force a rebuild. CI also caches the pnpm store, the embedding model, and
`.next/cache`.

GitHub scopes caches by branch, so the first run of a new pull request starts
cold. This workflow does not run on `main`, so `main` seeds no cache.

- [Testing](testing.md)
- [Git workflow](git/README.md)
