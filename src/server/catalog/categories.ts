import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { uuid } from "@/server/catalog/input";
import type { Database } from "@/server/db";
import { categories } from "@/server/db/schema";

export async function requireCategory(db: Database, id: z.infer<typeof uuid>) {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, id));
  if (!category)
    throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
  return category;
}
