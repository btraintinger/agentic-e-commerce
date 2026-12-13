// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createChat } from "@shadcn/helpers/ai-sdk";
import { afterEach, expect, test, vi } from "vitest";
import type { Shop } from "@/agent/shop";
import { Conversation } from "@/components/chat/conversation";
import {
  expandVariants,
  fakeShop,
  found,
  searchChat,
  textbox,
} from "../../../support/chat-fixtures";

afterEach(cleanup);

test("the cards of an older answer cannot add while a new reply streams", async () => {
  const chat = createChat()
    .user("Hoodie")
    .assistant(({ writer }) => {
      writer
        .tool("searchProducts", { input: found.input })
        .output(found.output);
    })
    .user("Thanks")
    .assistant("One two three four five six seven eight");
  const user = userEvent.setup();
  render(
    <Conversation
      transport={chat.transport({ delayMs: 100 })}
      shop={fakeShop()}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  await waitFor(() =>
    expect(screen.getAllByTestId("product-card")).toHaveLength(2),
  );
  for (const card of screen.getAllByTestId("product-card"))
    await expandVariants(card, user);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled(),
  );

  await user.type(textbox(), "Thanks{Enter}");
  await screen.findByRole("button", { name: "Stop" });

  for (const button of screen.getAllByRole("button", { name: /^Add / }))
    expect(button).toBeDisabled();
});

test("a search shows the trace, a card for each product and the model's answer", async () => {
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      shop={fakeShop()}
    />,
  );

  await user.type(textbox(), "Hoodie{Enter}");

  expect(await screen.findByText("I found two hoodies.")).toBeInTheDocument();
  const entries = screen.getAllByTestId("chat-entry");
  expect(entries.map((entry) => entry.dataset.role)).toEqual([
    "user",
    "assistant",
  ]);
  // The e2e driver reads the call from this element.
  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({ tool: "searchProducts", input: found.input });
  expect(screen.getAllByTestId("product-card")).toHaveLength(2);
  expect(
    screen.getByRole("button", { name: /Ran searchProducts/ }),
  ).toBeInTheDocument();
  // Only the model's own words are a text bubble, not the tool result.
  expect(document.body).not.toHaveTextContent("Which one would you like");
});

test("a card shows the whole product: number, full name, brand, description, every variant and every offer", async () => {
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      shop={fakeShop()}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  const [first, second] = await screen.findAllByTestId("product-card");

  expect(first).toHaveTextContent("#1");
  expect(first).toHaveTextContent("JKU Hoodie");
  expect(first).toHaveTextContent("JKU");
  expect(first).toHaveTextContent("A warm hoodie with the university logo");
  expect(within(first).getByTestId("product-tags")).toHaveTextContent(
    "hoodiewarm",
  );
  // Shared by both variants, so it is said once with the product.
  const details = within(first).getByTestId("product-attributes");
  expect(details).toHaveTextContent("Material");
  expect(details).toHaveTextContent("cotton");
  expect(details).toHaveTextContent("Color");
  expect(details).toHaveTextContent("navy");
  const variants = within(first).getAllByTestId("product-variant");
  expect(
    variants.map((variant) => variant.querySelector("h3")?.textContent),
  ).toEqual(["Navy / M", "Navy / L"]);
  expect(
    variants.map(
      (variant) =>
        variant.querySelector("[data-testid=variant-attributes]")?.textContent,
    ),
  ).toEqual(["Size: M", "Size: L"]);
  // Variants start collapsed, so no offer is shown yet.
  expect(within(first).queryAllByTestId("product-offer")).toHaveLength(0);
  await expandVariants(first, user);
  const offers = within(first).getAllByTestId("product-offer");
  expect(offers).toHaveLength(3);
  // The cheapest offer comes first.
  expect(offers[0]).toHaveTextContent("Nordic Gear");
  expect(offers[0]).toHaveTextContent("€45.00");
  expect(offers[0]).toHaveTextContent("Few left");
  expect(offers[1]).toHaveTextContent("Acme Outdoor");
  expect(offers[1]).toHaveTextContent("€49.00");
  expect(offers[1]).toHaveTextContent("€4.90 shipping · free from €150.00");
  expect(offers[1]).toHaveTextContent("2–4 days");
  expect(offers[1]).toHaveTextContent("In stock");
  expect(offers[2]).toHaveTextContent("Acme Outdoor");
  expect(offers[2]).toHaveTextContent("€51.00");
  for (const offerElement of offers)
    expect(
      within(offerElement).getByRole("button", { name: /^Add / }),
    ).toBeEnabled();

  expect(second).toHaveTextContent("#2");
  expect(second).toHaveTextContent(
    "JKU Hoodie Premium Edition with an Extra Long Name That Must Not Be Cut",
  );
  // The name is not cut off by the layout.
  expect(second?.querySelector(".truncate")).toBeNull();
});

test("the Add button of an offer calls shop.addOffer directly without appending a tool call", async () => {
  const shop = fakeShop();
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      shop={shop}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  const [card, second] = await screen.findAllByTestId("product-card");
  await expandVariants(card, user);
  await expandVariants(second, user);
  const [nordic] = within(card).getAllByTestId("product-offer");

  await user.click(within(nordic).getByRole("button", { name: /Add/ }));
  await user.click(within(second).getByRole("button", { name: /Add/ }));

  expect(shop.addOffer).toHaveBeenNthCalledWith(1, "o-hoodie-m-nord");
  expect(shop.addOffer).toHaveBeenNthCalledWith(2, "o-premium-s-nord");
  // Only the searchProducts tool call appears in the conversation.
  expect(screen.getAllByTestId("tool-call")).toHaveLength(1);
});

test("an addOffer error is shown as an alert and clears on the next successful add", async () => {
  const addOffer = vi
    .fn<Shop["addOffer"]>()
    .mockReturnValueOnce({
      error: "Only 10 of JKU Hoodie (Navy / M) available.",
    })
    .mockReturnValueOnce({ ok: true });
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      shop={{ addOffer }}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  const [card] = await screen.findAllByTestId("product-card");
  await expandVariants(card, user);
  const [add] = within(card).getAllByRole("button", { name: /^Add / });

  await user.click(add);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Only 10 of JKU Hoodie (Navy / M) available.",
  );

  await user.click(add);
  await waitFor(() =>
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
  );
});
