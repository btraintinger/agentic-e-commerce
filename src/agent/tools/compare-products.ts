import { tool } from "ai";
import { z } from "zod";
import { modelCompareOutput } from "../views";
import type { Shop } from "../shop";

export const compareProducts = (shop: Shop) =>
  tool({
    description:
      "Compares 2 to 4 products the user has already seen, by their numbers. The result is shown to the user as a comparison card with prices, delivery, stock and differing attributes, so it needs no further description: do not repeat it in a list or table.",
    inputSchema: z.object({
      products: z
        .array(z.int().min(1))
        .min(2)
        .max(4)
        .describe(
          "exactly the product numbers the user names, like [2, 3] for #2 and #3; each number once",
        ),
    }),
    execute: (input) => shop.compareProducts(input),
    // The chat shows the comparison; the model keeps a shorter one.
    toModelOutput: ({ output }) => modelCompareOutput(output),
  });
