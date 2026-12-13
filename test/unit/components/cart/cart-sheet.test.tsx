// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cartStorageName } from "@/cart/store";
import type { CartItem } from "@/cart/types";
import {
  CartProvider,
  useCartControls,
  useProductNumbers,
} from "@/components/cart/cart-provider";
import { CartSheet } from "@/components/cart/cart-sheet";
import { validateCart, type CartOffer } from "@/server/cart/validate";
import { memoryStorage } from "../../../support/shop-fixtures";

const validate = vi.hoisted(() => vi.fn());

vi.mock("@/trpc/client", () => ({
  useTRPCClient: () => ({ cart: { validate: { mutate: validate } } }),
}));

const hoodie: CartOffer = {
  offer: {
    id: "o1",
    variantId: "v1",
    vendorId: "v1",
    warehouseId: "w1",
    price: 4900,
    currency: "EUR",
    shippingCost: 0,
    freeShippingThreshold: null,
    deliveryDaysMin: 2,
    deliveryDaysMax: 4,
    stock: "ALOT",
  },
  productId: "p1",
  productName: "JKU Hoodie",
  variantId: "v1",
  variantName: "Navy / M",
  categoryId: "c",
  packageTax: 0,
  vendorName: "Acme Outdoor",
};
const mug: CartOffer = {
  offer: {
    id: "o2",
    variantId: "v2",
    vendorId: "v2",
    warehouseId: "w2",
    price: 1200,
    currency: "EUR",
    shippingCost: 295,
    freeShippingThreshold: 3900,
    deliveryDaysMin: 1,
    deliveryDaysMax: 1,
    stock: "LITTLE",
  },
  productId: "p2",
  productName: "JKU Mug",
  variantId: "v2",
  variantName: "White",
  categoryId: "c",
  packageTax: 300,
  vendorName: "Nordic Gear",
};
const otherWarehouse: CartOffer = {
  ...hoodie,
  offer: { ...hoodie.offer, id: "o3", warehouseId: "w9", price: 1000 },
  productId: "p3",
  productName: "JKU Cap",
  variantName: "Black",
};

const defaults: CartItem[] = [
  { offerId: "o1", quantity: 1 },
  { offerId: "o2", quantity: 2 },
];

/** The server over three offers: the real calculation, without a database. */
const answer = (input: Parameters<typeof validateCart>[0]) =>
  Promise.resolve(
    validateCart(
      input,
      [hoodie, mug, otherWarehouse],
      undefined,
      new Date("2026-11-20T12:00:00Z"),
    ),
  );

beforeEach(() => {
  validate.mockImplementation(answer);
});

afterEach(() => {
  cleanup();
  validate.mockReset();
});

function Filler({ items = defaults }: { items?: CartItem[] }) {
  const { add } = useCartControls();
  return (
    <button
      type="button"
      onClick={() => {
        for (const item of items) add(item.offerId, item.quantity);
      }}
    >
      Fill
    </button>
  );
}

function wrap(children: React.ReactNode, storage = memoryStorage().storage) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
        })
      }
    >
      <CartProvider storage={storage}>{children}</CartProvider>
    </QueryClientProvider>
  );
}

async function openCart(items?: CartItem[]) {
  const user = userEvent.setup();
  render(
    wrap(
      <>
        <CartSheet />
        <Filler items={items} />
      </>,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByTestId("cart-open"));
  await screen.findAllByTestId("cart-line");
  return user;
}

/** The sheet shows the quote of the current cart, not a placeholder. */
const settled = () =>
  waitFor(() =>
    expect(screen.getByTestId("cart-quote")).toHaveAttribute(
      "aria-busy",
      "false",
    ),
  );

test("the header button shows how many items are in the cart", async () => {
  render(
    wrap(
      <>
        <CartSheet />
        <Filler />
      </>,
    ),
  );
  const button = screen.getByTestId("cart-open");
  expect(button).toHaveAccessibleName("Cart");
  expect(screen.queryByTestId("cart-count")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Fill" }));

  expect(screen.getByTestId("cart-count")).toHaveTextContent("3");
  expect(button).toHaveAccessibleName("Cart, 3 items");
  expect(validate).not.toHaveBeenCalled();
});

test("the sheet lists the quoted items with number, variant, unit price, line total and stepper", async () => {
  await openCart();

  const lines = await screen.findAllByTestId("cart-line");
  expect(lines).toHaveLength(2);
  // Nobody gave the products a number yet (no chat), so there is no badge.
  expect(lines[0]).not.toHaveTextContent("#");
  expect(lines[0]).toHaveTextContent("JKU Hoodie");
  expect(lines[0]).toHaveTextContent("Navy / M · €49.00");
  expect(lines[0]).toHaveTextContent("€49.00");
  expect(lines[1]).toHaveTextContent("JKU Mug");
  expect(lines[1]).toHaveTextContent("White · €12.00");
  expect(lines[1]).toHaveTextContent("€24.00");
  expect(
    within(lines[1]).getByRole("group", { name: "Quantity of JKU Mug" }),
  ).toHaveTextContent("2");
});

test("the sheet asks the server for the items only and shows the totals", async () => {
  await openCart();

  expect(validate).toHaveBeenCalledOnce();
  expect(validate).toHaveBeenCalledWith({
    items: [
      { offerId: "o1", quantity: 1 },
      { offerId: "o2", quantity: 2 },
    ],
  });
  const summary = screen.getByTestId("cart-summary");
  expect(summary).toHaveTextContent("Items€73.00");
  expect(summary).toHaveTextContent("Shipping and package tax€8.90");
  expect(summary).toHaveTextContent("Total€81.90");
  expect(summary).toHaveTextContent("Delivery in 2–4 days · 2 packages");
});

test("the items are grouped by shipment with vendor, costs and a free shipping hint", async () => {
  await openCart();

  const groups = screen.getAllByTestId("cart-group");
  expect(groups).toHaveLength(2);
  expect(within(groups[0]).getByRole("heading")).toHaveTextContent(
    "Acme Outdoor",
  );
  expect(within(groups[0]).getAllByTestId("cart-line")).toHaveLength(1);
  expect(within(groups[0]).getByTestId("shipping-nudge")).toHaveTextContent(
    "Free shipping",
  );
  // "Free shipping" is shown once per group, not duplicated in the footer line.
  expect(groups[0].textContent?.match(/Free shipping/g)).toHaveLength(1);
  expect(groups[0]).toHaveTextContent("2–4 days");
  expect(within(groups[1]).getByRole("heading")).toHaveTextContent(
    "Nordic Gear",
  );
  // €24.00 of €39.00
  expect(within(groups[1]).getByTestId("shipping-nudge")).toHaveTextContent(
    "Add €15.00 more for free shipping",
  );
  expect(groups[1]).toHaveTextContent("€5.90 shipping + €3.00 package tax");
});

test("the hint is free shipping once the shipment reaches the threshold", async () => {
  await openCart([
    { offerId: "o1", quantity: 1 },
    { offerId: "o2", quantity: 9 },
  ]);

  // 9 mugs: €108.00 is more than €39.00.
  expect(screen.getAllByTestId("shipping-nudge")[1]).toHaveTextContent(
    "Free shipping",
  );
});

test("a vendor with two warehouses has two groups", async () => {
  await openCart([
    { offerId: "o1", quantity: 1 },
    { offerId: "o3", quantity: 1 },
  ]);

  expect(
    screen
      .getAllByTestId("cart-group")
      .map((group) => within(group).getByRole("heading").textContent),
  ).toEqual(["Acme Outdoor · Warehouse 1", "Acme Outdoor · Warehouse 2"]);
});

test("a blocked browser storage leaves a working cart", async () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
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

  expect(screen.getByTestId("cart-count")).toHaveTextContent("3");
  vi.restoreAllMocks();
});

test("the stepper changes the quantity, the quote follows, and the remove button removes the item", async () => {
  const user = await openCart();
  const [hoodieLine] = await screen.findAllByTestId("cart-line");

  await user.click(
    within(hoodieLine).getByRole("button", { name: "More JKU Hoodie" }),
  );
  await settled();
  expect(validate).toHaveBeenLastCalledWith({
    items: [
      { offerId: "o1", quantity: 2 },
      { offerId: "o2", quantity: 2 },
    ],
  });
  const [changed, mugLine] = screen.getAllByTestId("cart-line");
  expect(changed).toHaveTextContent("€98.00");
  expect(screen.getByTestId("cart-count")).toHaveTextContent("4");

  await user.click(
    within(changed).getByRole("button", { name: "Fewer JKU Hoodie" }),
  );
  await settled();
  expect(
    within(screen.getAllByTestId("cart-line")[0]).getByRole("button", {
      name: "Fewer JKU Hoodie",
    }),
  ).toBeDisabled();

  await user.click(
    within(mugLine).getByRole("button", { name: "Remove JKU Mug" }),
  );
  await settled();
  expect(screen.getAllByTestId("cart-line")).toHaveLength(1);
  expect(screen.getByTestId("cart-count")).toHaveTextContent("1");
  expect(screen.getByTestId("cart-summary")).toHaveTextContent("Total€49.00");
});

test("the buttons wait while a changed cart is being quoted again", async () => {
  const user = await openCart();
  let release: () => void = () => {};
  validate.mockImplementation(
    (input: Parameters<typeof validateCart>[0]) =>
      new Promise((resolve) => {
        release = () => resolve(answer(input));
      }),
  );

  await user.click(screen.getByRole("button", { name: "More JKU Hoodie" }));

  // The previous quote stays visible, and stepper + remove buttons wait.
  expect(screen.getByTestId("cart-quote")).toHaveAttribute("aria-busy", "true");
  expect(screen.getAllByTestId("cart-line")).toHaveLength(2);
  expect(
    screen.getByRole("button", { name: "More JKU Hoodie" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Remove JKU Hoodie" }),
  ).toBeDisabled();
  release();
  await settled();
  expect(screen.getByRole("button", { name: "More JKU Hoodie" })).toBeEnabled();
  expect(
    screen.getByRole("button", { name: "Remove JKU Hoodie" }),
  ).toBeEnabled();
});

test("the plus button is disabled at the maximum of the server, which the item names", async () => {
  const user = await openCart([{ offerId: "o2", quantity: 9 }]);
  const plus = screen.getByRole("button", { name: "More JKU Mug" });
  expect(screen.queryByTestId("cart-line-max")).not.toBeInTheDocument();

  await user.click(plus);
  await settled();

  expect(screen.getByRole("button", { name: "More JKU Mug" })).toBeDisabled();
  expect(screen.getByTestId("cart-line-max")).toHaveTextContent("Max 10");
  expect(screen.getByTestId("cart-count")).toHaveTextContent("10");
});

test("closing and opening the sheet again does not quote an unchanged cart again", async () => {
  const user = await openCart();

  await user.keyboard("{Escape}");
  await user.click(screen.getByTestId("cart-open"));

  expect(await screen.findAllByTestId("cart-line")).toHaveLength(2);
  expect(validate).toHaveBeenCalledOnce();
});

test("opening an empty cart asks the server nothing", async () => {
  const user = userEvent.setup();
  render(wrap(<CartSheet />));

  await user.click(screen.getByTestId("cart-open"));

  expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
  expect(screen.queryByTestId("cart-line")).not.toBeInTheDocument();
  expect(validate).not.toHaveBeenCalled();
});

test("the first load shows a loading state", async () => {
  validate.mockReturnValue(new Promise(() => {}));
  const user = userEvent.setup();
  render(
    wrap(
      <>
        <CartSheet />
        <Filler />
      </>,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByTestId("cart-open"));

  expect(await screen.findByText("Calculating the cart…")).toBeInTheDocument();
  expect(screen.queryByTestId("cart-line")).not.toBeInTheDocument();
});

test("an item the server cannot quote is a readable issue row that can be removed", async () => {
  validate.mockImplementation((input: Parameters<typeof validateCart>[0]) =>
    answer({
      items: input.items.map((item) =>
        item.offerId === "o2" ? { ...item, quantity: 11 } : item,
      ),
    }),
  );
  const user = await openCart();

  const issue = await screen.findByTestId("cart-issue");
  expect(issue).toHaveTextContent("JKU Mug (White) — Only 10 available");
  expect(issue).not.toHaveTextContent("o2");
  expect(screen.getAllByTestId("cart-line")).toHaveLength(1);

  validate.mockImplementation(answer);
  await user.click(
    within(issue).getByRole("button", { name: "Remove unavailable item" }),
  );
  await settled();

  expect(screen.queryByTestId("cart-issue")).not.toBeInTheDocument();
  expect(screen.getByTestId("cart-count")).toHaveTextContent("1");
});

test("a failed request shows an error alert with a Retry button", async () => {
  validate.mockRejectedValueOnce(new Error("network down"));
  const user = userEvent.setup();
  render(
    wrap(
      <>
        <CartSheet />
        <Filler />
      </>,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByTestId("cart-open"));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("network down");
  expect(screen.queryByTestId("cart-line")).not.toBeInTheDocument();

  validate.mockImplementation(answer);
  await user.click(within(alert).getByRole("button", { name: "Retry" }));

  expect(await screen.findAllByTestId("cart-line")).toHaveLength(2);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("the cart of the last visit is back after the first render, without a request", async () => {
  const { storage } = memoryStorage({
    [cartStorageName]: JSON.stringify({
      state: { items: [{ offerId: "o1", quantity: 2 }] },
      version: 2,
    }),
  });
  render(wrap(<CartSheet />, storage));

  expect(await screen.findByTestId("cart-count")).toHaveTextContent("2");
  expect(validate).not.toHaveBeenCalled();
});

test("only offer ids and quantities are written to the storage as the cart changes", async () => {
  const { storage, items } = memoryStorage();
  const user = userEvent.setup();
  render(
    wrap(
      <>
        <CartSheet />
        <Filler />
      </>,
      storage,
    ),
  );

  await user.click(screen.getByRole("button", { name: "Fill" }));

  const written = JSON.parse(items.get(cartStorageName) ?? "null") as {
    state: { items: CartItem[] };
  };
  expect(written.state.items).toEqual(defaults);
});

test("the Clear cart button empties the cart and disappears when empty", async () => {
  const user = await openCart();

  const clear = screen.getByTestId("cart-clear");
  expect(clear).toHaveTextContent("Clear cart");
  await user.click(clear);

  expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
  expect(screen.queryByTestId("cart-clear")).not.toBeInTheDocument();
  expect(screen.queryByTestId("cart-count")).not.toBeInTheDocument();
  expect(screen.queryByTestId("cart-line")).not.toBeInTheDocument();
});

test("product number badges update reactively as numbers are assigned or reset", async () => {
  function NumberControl() {
    const numbers = useProductNumbers();
    return (
      <>
        <button type="button" onClick={() => numbers.assign("p1")}>
          Assign
        </button>
        <button type="button" onClick={() => numbers.reset()}>
          Reset numbers
        </button>
      </>
    );
  }

  const user = userEvent.setup();
  render(
    wrap(
      <>
        <CartSheet />
        <Filler items={[{ offerId: "o1", quantity: 1 }]} />
        <NumberControl />
      </>,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await user.click(screen.getByTestId("cart-open"));
  const line = await screen.findByTestId("cart-line");
  expect(line).not.toHaveTextContent("#");

  // Sheet is modal (marks the page aria-hidden), so external chat updates fire on hidden controls.
  fireEvent.click(screen.getByRole("button", { name: "Assign", hidden: true }));
  expect(screen.getByTestId("cart-line")).toHaveTextContent("#1");

  fireEvent.click(
    screen.getByRole("button", { name: "Reset numbers", hidden: true }),
  );
  expect(screen.getByTestId("cart-line")).not.toHaveTextContent("#");
});
