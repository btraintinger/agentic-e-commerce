// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { ProductView } from "@/agent/views";
import { ProductActionsProvider } from "@/components/product/product-actions";
import { ProductCard } from "@/components/product/product-card";
import { expandVariants, hoodie, offer } from "../../../support/chat-fixtures";

afterEach(cleanup);

const plain = (name: string, size: string, shippingCost = 490) => ({
  name,
  attributes: { size, color: "White", gender: "unisex" },
  offers: [
    { ...offer("Zeta Shop", 3000, "ALOT"), shippingCost },
    {
      ...offer("Alpha Shop", 2500, "ALOT"),
      shippingCost,
      deliveryDays: { min: 1, max: 1 },
    },
  ],
});

function renderCard(product: ProductView) {
  render(
    <ProductActionsProvider add={vi.fn()} disabled={false}>
      <ol>
        <ProductCard product={product} />
      </ol>
    </ProductActionsProvider>,
  );
  return screen.getByTestId("product-card");
}

/** Variants start collapsed, so open them to see their offers. */
async function renderOpenCard(product: ProductView) {
  const card = renderCard(product);
  await expandVariants(card, userEvent.setup());
  return card;
}

const tee = (variants: ProductView["variants"]): ProductView => ({
  product: 3,
  name: "Tee",
  brand: "JKU",
  description: "A tee",
  tags: [],
  attributes: { fit: "Regular" },
  variants,
});

const variantsOf = (card: HTMLElement) =>
  within(card).getAllByTestId("product-variant");

/** The variant names, the way the model and the cart say them. */
const headers = (card: HTMLElement) =>
  variantsOf(card).map((variant) => variant.querySelector("h3")?.textContent);

/** The line of differing attributes under each variant name. */
const attributeLines = (card: HTMLElement) =>
  variantsOf(card).map(
    (variant) =>
      variant.querySelector("[data-testid=variant-attributes]")?.textContent ??
      null,
  );

test("clothing sizes are listed from small to large", () => {
  const card = renderCard(
    tee([
      plain("White / S", "S"),
      plain("White / L", "L"),
      plain("White / M", "M"),
      plain("White / XL", "XL"),
    ]),
  );

  expect(headers(card)).toEqual([
    "White / S",
    "White / M",
    "White / L",
    "White / XL",
  ]);
});

test("numeric sizes are listed ascending and other variants keep their order", () => {
  const shoes = renderCard(
    tee([plain("EU 44", "44"), plain("EU 38", "38"), plain("EU 40", "40")]),
  );
  expect(headers(shoes)).toEqual(["EU 38", "EU 40", "EU 44"]);
  cleanup();

  const other = renderCard(
    tee([plain("Zebra", "zebra"), plain("Apple", "apple")]),
  );
  expect(headers(other)).toEqual(["Zebra", "Apple"]);
});

test("what every variant shares is shown once, and only the differences head a variant", () => {
  const card = renderCard(
    tee([plain("White / S", "S"), plain("White / M", "M")]),
  );

  const details = within(card).getByTestId("product-attributes");
  expect(details).toHaveTextContent("Fit");
  expect(details).toHaveTextContent("Color");
  expect(details).toHaveTextContent("Gender");
  expect(card.textContent?.match(/unisex/g)).toHaveLength(1);
  expect(details.textContent?.match(/White/g)).toHaveLength(1);
  expect(attributeLines(card).join()).not.toContain("White");
  expect(headers(card)).toEqual(["White / S", "White / M"]);
  expect(attributeLines(card)).toEqual(["Size: S", "Size: M"]);
});

test("a shared value that the product has differently stays on the variants", () => {
  const product = tee([plain("White / S", "S"), plain("White / M", "M")]);
  const card = renderCard({
    ...product,
    attributes: { fit: "Regular", color: "Mixed" },
  });

  expect(attributeLines(card)).toEqual([
    "Size: S· Color: White",
    "Size: M· Color: White",
  ]);
});

test("a variant without differing attributes shows its name", () => {
  const card = renderCard(
    tee([
      {
        name: "Only",
        attributes: {},
        offers: [offer("Shop", 500, "ALOT")],
      },
    ]),
  );

  expect(headers(card)).toEqual(["Only"]);
  expect(attributeLines(card)).toEqual([null]);
});

test("the cheapest offer of a variant is first and has the Best price badge", async () => {
  const card = await renderOpenCard(tee([plain("White / S", "S")]));

  const [first, second] = within(card).getAllByTestId("product-offer");
  expect(first).toHaveTextContent("Alpha Shop");
  expect(first).toHaveTextContent("Best price");
  expect(first).toHaveTextContent("1 day");
  expect(second).toHaveTextContent("Zeta Shop");
  expect(second).not.toHaveTextContent("Best price");
  expect(card).toHaveTextContent("from");
  expect(card).toHaveTextContent("€25.00");
});

test("an offer without shipping costs says free shipping", async () => {
  const card = await renderOpenCard(tee([plain("White / S", "S", 0)]));

  const [first] = within(card).getAllByTestId("product-offer");
  expect(first).toHaveTextContent("Free shipping");
  expect(first).not.toHaveTextContent("€0.00");
});

test("the variant name is a heading, and the block is no landmark", () => {
  const card = renderCard(tee([plain("EU 38", "38")]));

  const [variant] = variantsOf(card);
  expect(variant?.tagName).toBe("DIV");
  expect(within(card).getByRole("heading", { name: "EU 38" })).toBeVisible();
  expect(within(card).queryByRole("region")).not.toBeInTheDocument();
  expect(within(card).queryByRole("banner")).not.toBeInTheDocument();
});

test("acronym attributes read in capitals", () => {
  const card = renderCard({
    ...tee([plain("16GB / 512GB SSD", "x")]),
    attributes: { ram: "16GB", ssd: "512GB", usb_ports: 3, fit: "Regular" },
  });

  const details = within(card).getByTestId("product-attributes");
  expect(details).toHaveTextContent("RAM");
  expect(details).toHaveTextContent("SSD");
  expect(details).toHaveTextContent("USB ports");
  expect(details).toHaveTextContent("Fit");
  expect(details).not.toHaveTextContent("Ram");
});

test("2XL and 3XL sort like XXL and XXXL, and decimal commas sort as numbers", () => {
  const sizes = renderCard(
    tee([
      plain("3XL", "3XL"),
      plain("XL", "XL"),
      plain("2XL", "2XL"),
      plain("S", "S"),
    ]),
  );
  expect(headers(sizes)).toEqual(["S", "XL", "2XL", "3XL"]);
  cleanup();

  const shoes = renderCard(
    tee([plain("EU 42,5", "42,5"), plain("EU 9", "9"), plain("EU 42", "42")]),
  );
  expect(headers(shoes)).toEqual(["EU 9", "EU 42", "EU 42,5"]);
});

test("every offer at the lowest price has the Best price badge, and a single offer has none", async () => {
  const tie = await renderOpenCard(
    tee([
      {
        name: "Tie",
        attributes: {},
        offers: [
          offer("A", 1000, "ALOT"),
          offer("B", 1200, "ALOT"),
          offer("C", 1000, "ALOT"),
        ],
      },
    ]),
  );
  const rows = within(tie).getAllByTestId("product-offer");
  expect(rows.map((row) => row.textContent?.includes("Best price"))).toEqual([
    true,
    true,
    false,
  ]);
  cleanup();

  const single = await renderOpenCard(
    tee([{ name: "One", attributes: {}, offers: [offer("A", 1000, "ALOT")] }]),
  );
  expect(single).not.toHaveTextContent("Best price");
});

test("few left is an outline badge and in stock a secondary one", async () => {
  const card = await renderOpenCard(
    tee([
      {
        name: "Stock",
        attributes: {},
        offers: [offer("A", 1000, "LITTLE"), offer("B", 1100, "ALOT")],
      },
    ]),
  );

  const [few, plentiful] = within(card).getAllByTestId("product-offer");
  const badge = (row: HTMLElement | undefined, text: string) =>
    within(row as HTMLElement).getByText(text);
  expect(badge(few, "Few left")).toHaveAttribute("data-variant", "outline");
  expect(badge(plentiful, "In stock")).toHaveAttribute(
    "data-variant",
    "secondary",
  );
});

test("the product name is a heading above the variant headings", () => {
  const card = renderCard(tee([plain("White / S", "S")]));

  expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(
    "#3Tee",
  );
  expect(
    within(card)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(["White / S"]);
});

test("Best price needs a more expensive offer in the same variant", async () => {
  const card = await renderOpenCard(
    tee([
      {
        name: "Same",
        attributes: {},
        offers: [offer("A", 1000, "ALOT"), offer("B", 1000, "ALOT")],
      },
    ]),
  );

  expect(within(card).getAllByTestId("product-offer")).toHaveLength(2);
  expect(card).not.toHaveTextContent("Best price");
});

test("a comma is a decimal point only for one digit after it", () => {
  // "38,5" is 38.5; "38,39" is not 38.39, so it does not sort before it.
  const card = renderCard(tee([plain("A", "38,39"), plain("B", "38,5")]));

  expect(headers(card)).toEqual(["B", "A"]);
});

test("every variant starts collapsed with a price and offer summary", async () => {
  const user = userEvent.setup();
  const card = renderCard({
    ...hoodie,
    variants: [
      ...hoodie.variants,
      {
        name: "Navy / XL",
        attributes: { color: "navy", size: "XL" },
        offers: [
          offer("Acme Outdoor", 5500, "ALOT"),
          offer("Nordic Gear", 5200, "ALOT"),
        ],
      },
    ],
  });
  const [first, second, third] = variantsOf(card);

  const firstTrigger = within(first).getByRole("button", { name: "Navy / M" });
  const secondTrigger = within(second).getByRole("button", {
    name: "Navy / L",
  });
  const thirdTrigger = within(third).getByRole("button", { name: "Navy / XL" });
  for (const trigger of [firstTrigger, secondTrigger, thirdTrigger])
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(within(card).queryAllByTestId("product-offer")).toHaveLength(0);

  const firstHeader = first.querySelector(
    "[data-slot=variant-header]",
  ) as HTMLElement;
  expect(firstHeader).toHaveTextContent("from €45.00");
  expect(firstHeader).toHaveTextContent("2 offers");

  const secondHeader = second.querySelector(
    "[data-slot=variant-header]",
  ) as HTMLElement;
  expect(secondHeader).toHaveTextContent("€51.00");
  expect(secondHeader).not.toHaveTextContent("from");
  expect(secondHeader).toHaveTextContent("1 offer");
  expect(within(second).queryAllByTestId("product-offer")).toHaveLength(0);

  await user.click(firstTrigger);
  expect(firstTrigger).toHaveAttribute("aria-expanded", "true");
  expect(within(first).getAllByTestId("product-offer")).toHaveLength(2);

  await user.click(secondTrigger);
  expect(secondTrigger).toHaveAttribute("aria-expanded", "true");
  expect(within(second).getAllByTestId("product-offer")).toHaveLength(1);
  expect(second).toHaveTextContent("Acme Outdoor");

  await user.click(thirdTrigger);
  expect(thirdTrigger).toHaveAttribute("aria-expanded", "true");
  expect(within(third).getAllByTestId("product-offer")).toHaveLength(2);
  expect(
    within(card).queryByRole("button", { name: /more offer/i }),
  ).not.toBeInTheDocument();

  await user.click(firstTrigger);
  expect(firstTrigger).toHaveAttribute("aria-expanded", "false");
  expect(within(first).queryAllByTestId("product-offer")).toHaveLength(0);
});

test("expanding a variant shows all offers immediately sorted cheapest first with no more-offers toggle", async () => {
  const user = userEvent.setup();
  const card = renderCard(
    tee([
      {
        name: "First",
        attributes: {},
        offers: [offer("Single", 1500, "ALOT")],
      },
      {
        name: "Three",
        attributes: {},
        offers: [
          offer("Expensive", 3000, "ALOT"),
          offer("Cheapest", 2000, "ALOT"),
          offer("Middle", 2500, "ALOT"),
        ],
      },
    ]),
  );
  const [, second] = variantsOf(card);

  await user.click(within(second).getByRole("button", { name: "Three" }));

  expect(
    within(second)
      .getAllByTestId("product-offer")
      .map((row) => row.textContent),
  ).toEqual([
    expect.stringContaining("Cheapest"),
    expect.stringContaining("Middle"),
    expect.stringContaining("Expensive"),
  ]);
  expect(
    within(card).queryByRole("button", { name: /more offer/i }),
  ).not.toBeInTheDocument();
});

test("busy cards still expand variants while keeping Add buttons disabled", async () => {
  const user = userEvent.setup();
  const onAdd = vi.fn();
  render(
    <ProductActionsProvider add={onAdd} disabled>
      <ol>
        <ProductCard product={hoodie} />
      </ol>
    </ProductActionsProvider>,
  );
  const card = screen.getByTestId("product-card");
  const [first, second] = variantsOf(card);
  expect(within(card).queryAllByRole("button", { name: /^Add / })).toHaveLength(
    0,
  );

  const firstTrigger = within(first).getByRole("button", { name: "Navy / M" });
  const secondTrigger = within(second).getByRole("button", {
    name: "Navy / L",
  });
  expect(firstTrigger).toBeEnabled();
  expect(secondTrigger).toBeEnabled();

  await user.click(firstTrigger);
  const firstAddButtons = within(first).getAllByRole("button", {
    name: /^Add /,
  });
  expect(firstAddButtons).toHaveLength(2);
  for (const button of firstAddButtons) expect(button).toBeDisabled();

  await user.click(secondTrigger);

  const addButtons = within(card).getAllByRole("button", { name: /^Add / });
  expect(addButtons).toHaveLength(3);
  for (const button of addButtons) expect(button).toBeDisabled();
  expect(onAdd).not.toHaveBeenCalled();
});

test("out-of-stock offers sort after in-stock offers, show Out of stock badge, disable Add, and never get Best price", async () => {
  const card = await renderOpenCard(
    tee([
      {
        name: "Mixed",
        attributes: {},
        offers: [
          offer("Cheapest Gone", 3000, "NO"),
          offer("Expensive InStock", 4900, "ALOT"),
          offer("SameAsBest Gone", 4500, "NO"),
          offer("Cheapest InStock", 4500, "LITTLE"),
        ],
      },
      {
        name: "SoldOutVariant",
        attributes: {},
        offers: [offer("Only Gone", 2000, "NO")],
      },
    ]),
  );

  // Card header shows lowest in-stock price (€45.00), ignoring cheaper out-of-stock offers (€20, €30).
  const cardAction = card.querySelector("[data-slot=card-action]");
  expect(cardAction).toHaveTextContent("from€45.00");

  const [mixed, soldOutVariant] = variantsOf(card);
  const mixedHeader = mixed.querySelector("[data-slot=variant-header]");
  expect(mixedHeader).toHaveTextContent("from €45.00");
  expect(mixedHeader).toHaveTextContent("4 offers");

  const rows = within(mixed).getAllByTestId("product-offer");
  expect(rows.map((row) => row.textContent)).toEqual([
    expect.stringContaining("Cheapest InStock"),
    expect.stringContaining("Expensive InStock"),
    expect.stringContaining("Cheapest Gone"),
    expect.stringContaining("SameAsBest Gone"),
  ]);
  expect(rows[0]).toHaveTextContent("Best price");
  expect(rows[1]).not.toHaveTextContent("Best price");
  expect(rows[2]).not.toHaveTextContent("Best price");
  expect(rows[3]).not.toHaveTextContent("Best price");

  expect(within(rows[0]).getByRole("button", { name: /^Add / })).toBeEnabled();
  expect(within(rows[1]).getByRole("button", { name: /^Add / })).toBeEnabled();
  expect(within(rows[2]).getByRole("button", { name: /^Add / })).toBeDisabled();
  expect(within(rows[3]).getByRole("button", { name: /^Add / })).toBeDisabled();
  expect(within(rows[2]).getByText("Out of stock")).toHaveAttribute(
    "data-variant",
    "destructive",
  );

  // Sold-out variant header shows Out of stock badge instead of a price.
  const soldOutHeader = soldOutVariant.querySelector(
    "[data-slot=variant-header]",
  ) as HTMLElement;
  expect(within(soldOutHeader).getByText("Out of stock")).toHaveAttribute(
    "data-variant",
    "destructive",
  );
  expect(soldOutHeader).not.toHaveTextContent("€");
});

test("Best price is not shown when only one offer is in stock, and a sold-out product shows Out of stock in the header", async () => {
  const oneInStock = await renderOpenCard(
    tee([
      {
        name: "OneBuyable",
        attributes: {},
        offers: [offer("Buyable", 4500, "ALOT"), offer("Gone", 5500, "NO")],
      },
    ]),
  );
  const header = oneInStock.querySelector(
    "[data-slot=variant-header]",
  ) as HTMLElement;
  expect(header).toHaveTextContent("€45.00");
  expect(header).not.toHaveTextContent("from");
  expect(oneInStock).not.toHaveTextContent("Best price");
  cleanup();

  const allGone = await renderOpenCard(
    tee([
      {
        name: "Gone",
        attributes: {},
        offers: [offer("Shop", 1000, "NO")],
      },
    ]),
  );
  const action = allGone.querySelector(
    "[data-slot=card-action]",
  ) as HTMLElement;
  expect(within(action).getByText("Out of stock")).toHaveAttribute(
    "data-variant",
    "destructive",
  );
  expect(action).not.toHaveTextContent("€");
  expect(within(allGone).getByRole("button", { name: /^Add / })).toBeDisabled();
});
