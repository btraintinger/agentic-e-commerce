import { tool } from "ai";
import { z } from "zod";
import { modelCartOutput } from "../views";
import type { Shop } from "../shop";

export const viewCart = (shop: Shop) =>
  tool({
    description:
      "Shows the cart with the final prices: items per vendor, shipping, package tax, the total, the delivery time and problems such as items out of stock.",
    inputSchema: z.object({}),
    execute: () => shop.viewCart(),
    toModelOutput: ({ output }) => modelCartOutput(output),
  });
