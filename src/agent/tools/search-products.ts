import { tool } from "ai";
import { z } from "zod";
import { modelSearchOutput } from "../views";
import type { Shop } from "../shop";

export const searchProducts = (shop: Shop) =>
  tool({
    description:
      "Searches the shop for products by meaning, not just by keywords, so a description of a need or occasion finds fitting products. Returns up to 5 products, each with a number, its variants and the offers of the vendors.",
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .min(1)
        .describe(
          "what to look for: a product name like 'rain jacket' or a description of the need like 'something to stay dry on the bike'; use the user's own words",
        ),
      minPriceEur: z
        .number()
        .min(0)
        .nullish()
        .describe(
          "Lowest price in euros, only if the user names one (e.g. 20 for 'over 20 euros'). Otherwise leave it out.",
        ),
      maxPriceEur: z
        .number()
        .positive()
        .nullish()
        .describe(
          "Highest price in euros, only if the user names a limit (e.g. 50 for 'under 50 euros'). Otherwise leave it out; never send 0.",
        ),
    }),
    execute: (input) => shop.searchProducts(input),
    // The chat shows the full result; the model keeps a shorter one.
    toModelOutput: ({ output }) => modelSearchOutput(output),
  });
