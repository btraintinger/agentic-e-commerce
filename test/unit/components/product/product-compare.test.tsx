// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { ProductView } from "@/agent/views";
import { ProductCompare } from "@/components/product/product-compare";
import { hoodie, offer, premium } from "../../../support/chat-fixtures";

afterEach(cleanup);

const tee: ProductView = {
  product: 3,
  name: "Tee",
  description: "A tee",
  tags: [],
  attributes: { material: "cotton", fit: "Slim" },
  variants: [
    {
      name: "White / M",
      attributes: { color: "white", size: "M" },
      offers: [
        {
          ...offer("Nordic Gear", 1990, "ALOT"),
          shippingCost: 0,
          deliveryDays: { min: 1, max: 1 },
        },
      ],
    },
  ],
};

const soldOut: ProductView = {
  ...tee,
  product: 4,
  name: "Gone Tee",
  attributes: { material: "wool" },
  variants: [
    {
      name: "White / M",
      attributes: { color: "white", size: "M" },
      offers: [offer("Nordic Gear", 900, "NO")],
    },
  ],
};

const rowOf = (name: string) =>
  within(screen.getByRole("table")).getByRole("row", {
    name: new RegExp(name),
  });

function renderCompare(...products: ProductView[]) {
  render(<ProductCompare products={products} />);
  return screen.getByTestId("product-compare");
}

test("shows one column per product with its number, name and brand", () => {
  renderCompare(hoodie, tee);

  const table = screen.getByRole("table", { name: "Product comparison" });
  expect(
    screen.getByRole("heading", { name: "Comparison", level: 2 }),
  ).toBeInTheDocument();
  const headers = within(table).getAllByRole("columnheader");
  expect(headers).toHaveLength(3);
  expect(headers[1]).toHaveTextContent("#1");
  expect(headers[1]).toHaveTextContent("JKU Hoodie");
  expect(headers[1]).toHaveTextContent("JKU");
  expect(within(headers[1]).getByLabelText("Product 1")).toBeInTheDocument();
  expect(headers[2]).toHaveTextContent("#3");
  expect(headers[2]).toHaveTextContent("Tee");
});

test("marks the lowest price and the fastest delivery and shows shipping and stock", () => {
  renderCompare(hoodie, tee);

  const price = rowOf("Lowest price");
  expect(within(price).getAllByRole("cell")[0]).toHaveTextContent("€45.00");
  expect(within(price).getAllByRole("cell")[1]).toHaveTextContent("€19.90");
  expect(within(price).getAllByRole("cell")[1]).toHaveTextContent("Best price");
  expect(within(price).getAllByRole("cell")[0]).not.toHaveTextContent(
    "Best price",
  );
  const delivery = rowOf("Delivery");
  expect(within(delivery).getAllByRole("cell")[0]).toHaveTextContent(
    "2–4 days",
  );
  expect(within(delivery).getAllByRole("cell")[1]).toHaveTextContent("1 day");
  expect(within(delivery).getAllByRole("cell")[1]).toHaveTextContent("Fastest");
  expect(within(rowOf("Shipping")).getAllByRole("cell")[1]).toHaveTextContent(
    "Free shipping",
  );
  expect(within(rowOf("Stock")).getAllByRole("cell")[0]).toHaveTextContent(
    "In stock",
  );
  expect(within(rowOf("Variants")).getAllByRole("cell")[0]).toHaveTextContent(
    "2",
  );
});

test("lists the differing attributes with a dash for a missing one and the shared ones below", () => {
  renderCompare(hoodie, tee);

  const fit = within(rowOf("Fit")).getAllByRole("cell");
  expect(fit[0]).toHaveTextContent("—");
  expect(fit[1]).toHaveTextContent("Slim");
  expect(screen.getByTestId("compare-shared")).toHaveTextContent(
    "Same for all: Material cotton",
  );
  expect(
    screen.queryByRole("row", { name: /^Material/ }),
  ).not.toBeInTheDocument();
});

test("with one product in stock nothing is marked best, as there is nothing to compare", () => {
  renderCompare(tee, soldOut);

  const price = within(rowOf("Lowest price")).getAllByRole("cell");
  expect(price[1]).toHaveTextContent("—");
  expect(price[1]).not.toHaveTextContent("€9.00");
  expect(screen.queryByText("Best price")).not.toBeInTheDocument();
  expect(screen.queryByText("Fastest")).not.toBeInTheDocument();
  expect(within(rowOf("Stock")).getAllByRole("cell")[1]).toHaveTextContent(
    "Out of stock",
  );
  expect(within(rowOf("Delivery")).getAllByRole("cell")[1]).toHaveTextContent(
    "—",
  );
});

const twoVendors: ProductView = {
  ...tee,
  product: 5,
  name: "Two Vendors Tee",
  variants: [
    {
      name: "White / M",
      attributes: { color: "white", size: "M" },
      offers: [
        {
          ...offer("Fast Shop", 2500, "ALOT"),
          deliveryDays: { min: 1, max: 1 },
        },
        {
          ...offer("Cheap Shop", 1500, "ALOT"),
          deliveryDays: { min: 6, max: 8 },
        },
      ],
    },
  ],
};

test("price, vendor, shipping and delivery of a product come from its cheapest offer", () => {
  renderCompare(twoVendors, hoodie);

  const price = within(rowOf("Lowest price")).getAllByRole("cell")[0];
  expect(price).toHaveTextContent("€15.00");
  expect(price).toHaveTextContent("from Cheap Shop");
  const delivery = within(rowOf("Delivery")).getAllByRole("cell")[0];
  expect(delivery).toHaveTextContent("6–8 days");
  expect(delivery).not.toHaveTextContent("1 day");
  expect(delivery).not.toHaveTextContent("Fastest");
  expect(within(rowOf("Delivery")).getAllByRole("cell")[1]).toHaveTextContent(
    "Fastest",
  );
});

test("says that price, shipping and delivery are those of the cheapest offer, and badges do not wrap", () => {
  renderCompare(hoodie, tee);

  expect(screen.getByTestId("compare-note")).toHaveTextContent(
    "Price, shipping and delivery are those of each product's cheapest offer.",
  );
  expect(screen.getByText("Best price")).toHaveClass("whitespace-nowrap");
  expect(screen.getByText("Fastest")).toHaveClass("whitespace-nowrap");
});

test("a missing value is announced as not available", () => {
  renderCompare(tee, soldOut);

  expect(
    within(rowOf("Lowest price")).getByRole("img", { name: "Not available" }),
  ).toBeInTheDocument();
});

test("four products with a long name keep every column in a scrollable region", () => {
  renderCompare(hoodie, premium, tee, soldOut);

  const region = screen.getByRole("region", { name: "Scrollable comparison" });
  expect(region).toHaveAttribute("tabindex", "0");
  expect(region).toHaveClass("overflow-x-auto");
  expect(within(region).getAllByRole("columnheader")).toHaveLength(5);
  expect(region).toHaveTextContent(premium.name);
});
