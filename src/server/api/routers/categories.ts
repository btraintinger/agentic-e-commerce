import { asc } from "drizzle-orm";
import { createTRPCRouter, publicProcedure } from "@/server/api/trpc";
import { requireCategory } from "@/server/catalog/categories";
import { catalogIdInput } from "@/server/catalog/input";
import { listProducts } from "@/server/catalog/products";
import { categories } from "@/server/db/schema";

export const categoriesRouter = createTRPCRouter({
  list: publicProcedure.query(({ ctx }) =>
    ctx.getDb().select().from(categories).orderBy(asc(categories.id)),
  ),
  products: publicProcedure
    .input(catalogIdInput)
    .query(async ({ ctx, input }) => {
      const db = ctx.getDb();
      const category = await requireCategory(db, input.id);
      return listProducts(db, { category: category.id });
    }),
});
