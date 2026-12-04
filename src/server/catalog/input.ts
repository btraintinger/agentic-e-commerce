import { z } from "zod";
import { embeddingProfile } from "@/catalog/embedding-profile";

export const uuid = z.uuid();
export const catalogIdInput = z.object({ id: uuid });
export const semanticQuery = z.object({
  profile: z.literal(embeddingProfile.id),
  embedding: z
    .array(z.number().min(-1).max(1))
    .length(embeddingProfile.dimensions)
    .refine((embedding) => {
      const normSquared = embedding.reduce(
        (sum, value) => sum + value * value,
        0,
      );
      return Math.abs(normSquared - 1) < 0.01;
    }, "Embedding must be unit-normalized"),
  /**
   * Keeps only products at most this much farther away than the nearest one,
   * and products that contain `q` literally. Without it, all products rank.
   */
  maxGap: z.number().min(0).max(2).optional(),
});
export const productFilters = z
  .object({
    category: uuid.optional(),
    q: z.string().trim().optional(),
    minPrice: z.int().optional(),
    maxPrice: z.int().optional(),
    semantic: semanticQuery.optional(),
    limit: z.int().min(1).max(100).optional(),
    offset: z.int().min(0).max(10_000).optional(),
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    { path: ["maxPrice"], message: "maxPrice must not be below minPrice" },
  );
