import {
  and,
  cosineDistance,
  eq,
  exists,
  ilike,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import type { z } from "zod";
import type { productFilters, uuid } from "@/server/catalog/input";
import type { Database } from "@/server/db";
import {
  offers,
  productEmbeddings,
  type products,
  variants,
  type vendors,
} from "@/server/db/schema";

type ProductFilters = z.infer<typeof productFilters>;
type SemanticQuery = NonNullable<ProductFilters["semantic"]>;
type ProductColumns = typeof products;

type OfferRow = Omit<typeof offers.$inferSelect, "variantId"> & {
  vendor: Pick<typeof vendors.$inferSelect, "name">;
};
type VariantRow = Omit<typeof variants.$inferSelect, "productId"> & {
  offers: OfferRow[];
};
type ProductRow = typeof products.$inferSelect & { variants: VariantRow[] };

const defaultSemanticLimit = 10;

// Compare text by Unicode rules whatever the database locale is.
const unicode = (column: SQLWrapper) =>
  sql`${column} collate pg_catalog.pg_c_utf8`;

function matchesText(product: ProductColumns, text: string) {
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  return or(
    ilike(unicode(product.name), pattern),
    ilike(unicode(product.description), pattern),
    ilike(unicode(product.brand), pattern),
    sql`exists (select 1 from unnest(${product.tags}) as tag(value)
      where ${unicode(sql`tag.value`)} ilike ${pattern})`,
  );
}

// The casts keep a price bound beyond the integer range from failing the query.
function hasOfferInPriceRange(
  db: Database,
  product: ProductColumns,
  minPrice?: number,
  maxPrice?: number,
) {
  if (minPrice === undefined && maxPrice === undefined) return undefined;
  return exists(
    db
      .select({ id: offers.id })
      .from(offers)
      .innerJoin(variants, eq(offers.variantId, variants.id))
      .where(
        and(
          eq(variants.productId, product.id),
          minPrice === undefined
            ? undefined
            : sql`${offers.price} >= ${minPrice}::bigint`,
          maxPrice === undefined
            ? undefined
            : sql`${offers.price} <= ${maxPrice}::bigint`,
        ),
      ),
  );
}

// Every given condition must hold. With `semantic`, `q` ranks instead.
function buildFilter(
  db: Database,
  product: ProductColumns,
  { category, q, minPrice, maxPrice, semantic }: ProductFilters,
  id?: z.infer<typeof uuid>,
) {
  return and(
    id === undefined ? undefined : eq(product.id, id),
    category === undefined ? undefined : eq(product.categoryId, category),
    q && !semantic ? matchesText(product, q) : undefined,
    semantic?.maxGap === undefined
      ? undefined
      : closeEnough(product, semantic, semantic.maxGap, q),
    hasOfferInPriceRange(db, product, minPrice, maxPrice),
  );
}

// The distances of one query lie close together, so the limit is relative to
// the nearest product of the whole catalog, whatever the other filters keep.
function closeEnough(
  product: ProductColumns,
  query: SemanticQuery,
  maxGap: number,
  q?: string,
) {
  const nearest = sql`(
    select min(${cosineDistance(productEmbeddings.embedding, query.embedding)})
    from ${productEmbeddings}
    where ${productEmbeddings.profile} = ${query.profile}
  )`;
  return or(
    q ? matchesText(product, q) : undefined,
    sql`${distanceTo(product, query)} <= ${nearest} + ${maxGap}`,
  );
}

function distanceTo(product: ProductColumns, query: SemanticQuery) {
  const storedEmbedding = sql`(
    select ${productEmbeddings.embedding} from ${productEmbeddings}
    where ${productEmbeddings.productId} = ${product.id}
      and ${productEmbeddings.profile} = ${query.profile}
  )`;
  return cosineDistance(storedEmbedding, query.embedding);
}

// Literal matches first, then the nearest embedding. A product without an
// embedding for the profile has no distance and sorts last.
function buildSemanticOrder(
  product: ProductColumns,
  query: SemanticQuery,
  q?: string,
) {
  return [
    ...(q
      ? [sql`(case when ${matchesText(product, q)} then 0 else 1 end)`]
      : []),
    distanceTo(product, query),
    sql`${product.id} asc`,
  ];
}

function toOffer({
  deliveryDaysMin,
  deliveryDaysMax,
  freeShippingThreshold,
  vendor,
  ...offer
}: OfferRow) {
  return {
    ...offer,
    vendorName: vendor.name,
    deliveryDays: { min: deliveryDaysMin, max: deliveryDaysMax },
    ...(freeShippingThreshold === null ? {} : { freeShippingThreshold }),
  };
}

function toProduct({
  brand,
  variants: productVariants,
  ...product
}: ProductRow) {
  return {
    ...product,
    ...(brand === null ? {} : { brand }),
    variants: productVariants.map(({ offers: variantOffers, ...variant }) => ({
      ...variant,
      offers: variantOffers.map(toOffer),
    })),
  };
}

export async function listProducts(
  db: Database,
  filters: ProductFilters = {},
  id?: z.infer<typeof uuid>,
) {
  const { q, semantic, limit, offset } = filters;

  const rows = await db.query.products.findMany({
    where: {
      RAW: (product) => buildFilter(db, product, filters, id) ?? sql`true`,
    },
    orderBy: semantic
      ? (product) => buildSemanticOrder(product, semantic, q)
      : { id: "asc" },
    limit: limit ?? (semantic ? defaultSemanticLimit : undefined),
    offset,
    with: {
      variants: {
        columns: { productId: false },
        orderBy: { id: "asc" },
        with: {
          offers: {
            columns: { variantId: false },
            orderBy: { price: "asc", id: "asc" },
            with: { vendor: { columns: { name: true } } },
          },
        },
      },
    },
  });

  return rows.map(toProduct);
}
