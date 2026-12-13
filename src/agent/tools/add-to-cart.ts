import { tool } from "ai";
import { z } from "zod";
import { modelCartOutput } from "../views";
import type { Shop } from "../shop";

export const addToCart = (shop: Shop) =>
  tool({
    description:
      "Adds items of a product to the cart. The quantity is how many to add (default 1), not the new total.",
    inputSchema: z.object({
      product: z.int().min(1).describe("the number of the product"),
      variant: z
        .string()
        .trim()
        .nullish()
        .describe(
          "name or attributes of the variant, for example 'Navy / M'; needed unless the product has one variant or the cart holds it once",
        ),
      vendor: z
        .string()
        .trim()
        .nullish()
        .describe(
          "name of the vendor; without it the cheapest offer is used, or the line already in the cart",
        ),
      quantity: z
        .int()
        .min(1)
        .nullish()
        .describe("how many to add; defaults to 1"),
    }),
    execute: (input) =>
      shop.addToCart({
        ...input,
        quantity: input.quantity ?? 1,
      }),
    toModelOutput: ({ output }) => modelCartOutput(output),
  });
