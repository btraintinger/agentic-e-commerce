import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createChat } from "@shadcn/helpers/ai-sdk";
import { vi } from "vitest";
import type { ProductView } from "@/agent/views";
import type { Shop } from "@/agent/shop";

export function textbox() {
  return screen.getByRole("textbox", { name: "Message" });
}

/** Variants start collapsed; open every one inside `root`. */
export async function expandVariants(root: HTMLElement, user: UserEvent) {
  for (const variant of within(root).getAllByTestId("product-variant")) {
    const trigger = within(variant).getByRole("button", {
      name: variant.querySelector("h3")?.textContent ?? "",
    });
    if (trigger.getAttribute("aria-expanded") !== "true")
      await user.click(trigger);
  }
}

let nextOfferId = 1;
export const offer = (
  vendor: string,
  price: number,
  stock: "NO" | "LITTLE" | "ALOT",
  id = `o-${nextOfferId++}`,
) => ({
  id,
  vendor,
  price,
  shippingCost: 490,
  freeShippingThreshold: 15000,
  deliveryDays: { min: 2, max: 4 },
  stock,
});

export const hoodie: ProductView = {
  product: 1,
  name: "JKU Hoodie",
  brand: "JKU",
  description: "A warm hoodie with the university logo",
  tags: ["hoodie", "warm"],
  attributes: { material: "cotton" },
  variants: [
    {
      name: "Navy / M",
      attributes: { color: "navy", size: "M" },
      offers: [
        offer("Acme Outdoor", 4900, "ALOT", "o-hoodie-m-acme"),
        offer("Nordic Gear", 4500, "LITTLE", "o-hoodie-m-nord"),
      ],
    },
    {
      name: "Navy / L",
      attributes: { color: "navy", size: "L" },
      offers: [offer("Acme Outdoor", 5100, "ALOT", "o-hoodie-l-acme")],
    },
  ],
};

export const premium: ProductView = {
  ...hoodie,
  product: 2,
  name: "JKU Hoodie Premium Edition with an Extra Long Name That Must Not Be Cut",
  brand: undefined,
  variants: [
    {
      name: "Black / S",
      attributes: {},
      offers: [offer("Nordic Gear", 5900, "ALOT", "o-premium-s-nord")],
    },
  ],
};

export const found = {
  input: { query: "hoodie", maxPriceEur: 60 },
  output: { products: [hoodie, premium] },
};

export function searchChat() {
  return createChat()
    .user("Hoodie")
    .assistant(({ writer }) => {
      writer
        .tool("searchProducts", { input: found.input })
        .output(found.output);
      writer.text("I found two hoodies.");
    });
}

/** The shop of the product card Add buttons. */
export function fakeShop() {
  return {
    addOffer: vi.fn(() => ({ ok: true as const })),
  } satisfies Pick<Shop, "addOffer">;
}
