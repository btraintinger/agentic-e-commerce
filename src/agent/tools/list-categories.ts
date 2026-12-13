import { tool } from "ai";
import { z } from "zod";
import type { Shop } from "../shop";

export const listCategories = (shop: Shop) =>
  tool({
    description:
      "Lists all product categories in the shop with their names and descriptions. Use this when the user asks what the shop sells or wants an overview of available categories.",
    inputSchema: z.object({}),
    execute: () => shop.listCategories(),
  });
