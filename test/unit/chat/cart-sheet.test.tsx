// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import type { CartLine } from "@/agent/types";
import { CartProvider, useCart } from "@/components/cart/cart-provider";
import { CartSheet } from "@/components/cart/cart-sheet";

const validate = vi.hoisted(() => vi.fn());

vi.mock("@/trpc/client", () => ({
  useTRPC: () => ({
    cart: {
      validate: {
        mutationOptions: () => ({
          mutationFn: (input: unknown) => validate(input) as Promise<unknown>,
        }),
      },
    },
  }),
}));

afterEach(cleanup);

const hoodie: CartLine = {
  offerId: "o1",
  name: "JKU Hoodie",
  variantName: "Navy / M",
  price: 4900,
  quantity: 1,
};
const mug: CartLine = {
  offerId: "o2",
  name: "JKU Mug",
  variantName: "White",
  price: 1200,
  quantity: 2,
};

// Stands in for the chat, which fills the cart through the same context.
function Filler() {
  const { add } = useCart();
  return (
    <button
      type="button"
      onClick={() => {
        add(hoodie);
        add(mug);
      }}
    >
      Fill
    </button>
  );
}

async function openCart() {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <CartSheet />
        <Filler />
      </CartProvider>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Fill" }));
  return user;
}

test("the header button shows how many items are in the cart", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <CartSheet />
        <Filler />
      </CartProvider>
    </QueryClientProvider>,
  );
  const button = screen.getByTestId("cart-open");
  expect(button).toHaveAccessibleName("Cart");
  expect(screen.queryByTestId("cart-count")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Fill" }));

  expect(screen.getByTestId("cart-count")).toHaveTextContent("3");
  expect(button).toHaveAccessibleName("Cart, 3 items");
});

test("the sheet lists numbered lines with unit price and subtotal", async () => {
  const user = await openCart();
  await user.click(screen.getByTestId("cart-open"));

  const lines = await screen.findAllByTestId("cart-line");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toHaveTextContent("1");
  expect(lines[0]).toHaveTextContent("JKU Hoodie");
  expect(lines[0]).toHaveTextContent("Navy / M · €49.00");
  expect(lines[1]).toHaveTextContent("2");
  expect(lines[1]).toHaveTextContent("JKU Mug");
  expect(lines[1]).toHaveTextContent("€24.00");
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText("Subtotal").parentElement).toHaveTextContent(
    "€73.00",
  );
});

test("the stepper changes the quantity and the remove button removes the line", async () => {
  const user = await openCart();
  await user.click(screen.getByTestId("cart-open"));
  const [hoodieLine, mugLine] = await screen.findAllByTestId("cart-line");

  await user.click(
    within(hoodieLine).getByRole("button", {
      name: "More JKU Hoodie",
    }),
  );
  expect(hoodieLine).toHaveTextContent("€98.00");
  expect(screen.getByTestId("cart-count")).toHaveTextContent("4");

  const fewer = within(hoodieLine).getByRole("button", {
    name: "Fewer JKU Hoodie",
  });
  await user.click(fewer);
  expect(fewer).toBeDisabled();

  await user.click(
    within(mugLine).getByRole("button", {
      name: "Remove JKU Mug",
    }),
  );
  expect(screen.getAllByTestId("cart-line")).toHaveLength(1);
  expect(screen.getByTestId("cart-count")).toHaveTextContent("1");
});

test("Check total shows shipping, the grand total and issues", async () => {
  validate.mockResolvedValue({
    totals: { shipping: 490, grand: 7790 },
    issues: [{ code: "LOW_STOCK", offerId: "o1", message: "Only 1 left." }],
  });
  const user = await openCart();
  await user.click(screen.getByTestId("cart-open"));

  await user.click(await screen.findByRole("button", { name: "Check total" }));

  expect(validate).toHaveBeenCalledWith({
    items: [
      { offerId: "o1", quantity: 1 },
      { offerId: "o2", quantity: 2 },
    ],
  });
  expect(await screen.findByText("Shipping")).toBeInTheDocument();
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("€4.90");
  expect(dialog).toHaveTextContent("€77.90");
  expect(dialog).toHaveTextContent("Only 1 left.");

  // A changed cart has not been checked yet.
  await user.click(screen.getByRole("button", { name: "More JKU Hoodie" }));
  expect(screen.queryByText("Shipping")).not.toBeInTheDocument();
});

test("an empty cart says so and cannot be checked", async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <CartSheet />
      </CartProvider>
    </QueryClientProvider>,
  );

  await user.click(screen.getByTestId("cart-open"));

  expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
  expect(screen.queryByTestId("cart-line")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Check total" })).toBeDisabled();
});
