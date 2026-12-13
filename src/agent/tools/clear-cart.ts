import { tool } from "ai";
import { z } from "zod";
import { modelCartOutput } from "../views";
import type { Shop } from "../shop";

export const clearCart = (shop: Shop) =>
  tool({
    description: "Removes every item from the cart.",
    inputSchema: z.object({}),
    execute: () => shop.clearCart(),
    toModelOutput: ({ output }) => modelCartOutput(output),
  });
