import { tool } from "ai";
import { z } from "zod";
import { modelCartOutput } from "../views";
import type { Shop } from "../shop";

export const removeFromCart = (shop: Shop) =>
  tool({
    description:
      "Removes a product from the cart, or reduces its quantity. Without quantity, removes the whole line (or all lines of the product if variant and vendor are also omitted).",
    inputSchema: z.object({
      product: z.int().min(1).describe("the number of the product"),
      variant: z
        .string()
        .trim()
        .nullish()
        .describe("name or attributes of the variant to remove"),
      vendor: z
        .string()
        .trim()
        .nullish()
        .describe("name of the vendor to remove"),
      quantity: z
        .int()
        .min(1)
        .nullish()
        .describe("how many to remove; leave out to remove the entire line"),
    }),
    execute: (input) => shop.removeFromCart(input),
    toModelOutput: ({ output }) => modelCartOutput(output),
  });
