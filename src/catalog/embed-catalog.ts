import { eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db";
import { categories, productEmbeddings, products } from "@/server/db/schema";
import { embedCatalogText, productPassage } from "./embed-text";
import { embeddingProfile } from "./embedding-profile";

// Embeds every product and upserts one embedding per product. Returns the
// number of embedded products.
export async function embedCatalog(db: Database) {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      brand: products.brand,
      tags: products.tags,
      attributes: products.attributes,
      category: categories.name,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .orderBy(products.id);

  const entries: (typeof productEmbeddings.$inferInsert)[] = [];
  for (const row of rows) {
    entries.push({
      productId: row.id,
      profile: embeddingProfile.id,
      embedding: await embedCatalogText("passage", productPassage(row)),
    });
  }

  if (entries.length > 0) {
    await db
      .insert(productEmbeddings)
      .values(entries)
      .onConflictDoUpdate({
        target: productEmbeddings.productId,
        set: {
          profile: sql`excluded.profile`,
          embedding: sql`excluded.embedding`,
        },
      });
  }
  return entries.length;
}
