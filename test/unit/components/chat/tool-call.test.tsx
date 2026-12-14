// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createChat } from "@shadcn/helpers/ai-sdk";
import { afterEach, expect, test, vi } from "vitest";
import { Chat } from "@/components/chat/chat";
import { ProductActionsProvider } from "@/components/product/product-actions";
import { ToolCall, type ToolPart } from "@/components/chat/tool-call";
import {
  expandVariants,
  found,
  hoodie,
  premium,
  textbox,
} from "../../../support/chat-fixtures";

afterEach(cleanup);

test("renders a tool call as a line that expands to input and output", async () => {
  const chat = createChat()
    .user("Weather in Linz?")
    .assistant(({ writer }) => {
      writer
        .tool("getWeather", { input: { city: "Linz" } })
        .output({ temperature: 21 });
      writer.text("It is 21 degrees.");
    });
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  await user.type(textbox(), "Weather in Linz?{Enter}");

  const line = await screen.findByRole("button", { name: /Ran getWeather/ });
  expect(await screen.findByText("It is 21 degrees.")).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("temperature");

  await user.click(line);
  const trace = line.closest("[data-slot=trace]") as HTMLElement;
  await waitFor(() => expect(trace).toHaveTextContent('"city": "Linz"'));
  expect(trace).toHaveTextContent('"temperature": 21');
});

test("renders a listCategories tool call as a foldable trace with no product cards", async () => {
  const chat = createChat()
    .user("What do you sell?")
    .assistant(({ writer }) => {
      writer.tool("listCategories", { input: {} }).output({
        categories: [
          { name: "Books", description: "Textbooks and technical guides" },
        ],
      });
      writer.text("We carry Books.");
    });
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  await user.type(textbox(), "What do you sell?{Enter}");

  const line = await screen.findByRole("button", {
    name: /Ran listCategories/,
  });
  expect(await screen.findByText("We carry Books.")).toBeInTheDocument();
  expect(screen.queryByTestId("product-card")).not.toBeInTheDocument();
  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({ tool: "listCategories", input: {} });

  await user.click(line);
  const trace = line.closest("[data-slot=trace]") as HTMLElement;
  await waitFor(() => expect(trace).toHaveTextContent('"name": "Books"'));
});

test("renders dynamic tools, running, failed and denied states", () => {
  const input = { query: "bag" };
  const parts: ToolPart[] = [
    {
      type: "dynamic-tool",
      toolName: "search",
      toolCallId: "1",
      state: "input-available",
      input,
    },
    {
      type: "dynamic-tool",
      toolName: "lookup",
      toolCallId: "2",
      state: "output-error",
      input,
      errorText: "No stock",
    },
    {
      type: "tool-order",
      toolCallId: "3",
      state: "output-denied",
      input,
      approval: { id: "a", approved: false },
    },
  ];
  const { rerender } = render(<ToolCall part={parts[0]} running />);
  expect(screen.getByText("Running search")).toBeInTheDocument();

  rerender(<ToolCall part={parts[0]} running={false} />);
  expect(screen.getByText("Failed to run search")).toBeInTheDocument();

  rerender(<ToolCall part={parts[1]} running={false} />);
  expect(
    screen.getByRole("button", { name: /Failed to run lookup/ }),
  ).toBeInTheDocument();

  rerender(<ToolCall part={parts[2]} running={false} />);
  expect(screen.getByText("Denied order")).toBeInTheDocument();
});

test("a card cannot add while the chat is busy", async () => {
  const user = userEvent.setup();
  const part: ToolPart = {
    type: "tool-searchProducts",
    toolCallId: "1",
    state: "output-available",
    input: found.input,
    output: found.output,
  };
  const onAdd = vi.fn();
  const { rerender } = render(
    <ProductActionsProvider add={onAdd} disabled>
      <ToolCall part={part} running />
    </ProductActionsProvider>,
  );
  for (const card of screen.getAllByTestId("product-card"))
    await expandVariants(card, user);
  for (const button of screen.getAllByRole("button", { name: /Add/ }))
    expect(button).toBeDisabled();

  rerender(
    <ProductActionsProvider add={onAdd} disabled={false}>
      <ToolCall part={part} running={false} />
    </ProductActionsProvider>,
  );
  for (const button of screen.getAllByRole("button", { name: /Add/ }))
    expect(button).toBeEnabled();
});

test("a tool that returns an error is a failed line, with the error in the call data", () => {
  render(
    <ToolCall
      part={{
        type: "tool-addToCart",
        toolCallId: "1",
        state: "output-available",
        input: { product: 12, quantity: 1 },
        output: { error: "No product 12. Known: 1–10." },
      }}
      running={false}
    />,
  );

  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({
    tool: "addToCart",
    input: { product: 12, quantity: 1 },
    error: "No product 12. Known: 1–10.",
  });
  expect(
    screen.getByRole("button", { name: /Ran addToCart/ }),
  ).toBeInTheDocument();
  expect(document.querySelector("[data-status=error]")).not.toBeNull();
});

test("a cart result is only shown in the foldable output", async () => {
  const user = userEvent.setup();
  render(
    <ToolCall
      part={{
        type: "tool-viewCart",
        toolCallId: "1",
        state: "output-available",
        input: {},
        output: { lines: [], total: "€0.00" },
      }}
      running={false}
    />,
  );
  expect(screen.queryByTestId("product-card")).not.toBeInTheDocument();
  expect(screen.queryByText("€0.00")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /Ran viewCart/ }));
  expect(await screen.findByText(/"total": "€0.00"/)).toBeInTheDocument();
});

test("a tool that threw shows the failed line with the error and no extra text", () => {
  render(
    <ToolCall
      part={{
        type: "tool-searchProducts",
        toolCallId: "1",
        state: "output-error",
        input: found.input,
        errorText: "Invalid input",
      }}
      running={false}
    />,
  );

  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({
    tool: "searchProducts",
    input: found.input,
    error: "Invalid input",
  });
  expect(document.body).not.toHaveTextContent("ask again");
});

test("renders valid product cards and ignores malformed entries in searchProducts output", () => {
  render(
    <ToolCall
      part={{
        type: "tool-searchProducts",
        toolCallId: "1",
        state: "output-available",
        input: found.input,
        output: { products: [hoodie, { broken: true }, null] },
      }}
      running={false}
    />,
  );

  const cards = screen.getAllByTestId("product-card");
  expect(cards).toHaveLength(1);
  expect(cards[0]).toHaveTextContent("JKU Hoodie");
});

test("ignores products with missing variant offers, non-array tags, or malformed offers", () => {
  render(
    <ToolCall
      part={{
        type: "tool-searchProducts",
        toolCallId: "1",
        state: "output-available",
        input: found.input,
        output: {
          products: [
            hoodie,
            {
              ...hoodie,
              product: 2,
              variants: [{ name: "Navy / M", attributes: {} }],
            },
            { ...hoodie, product: 3, tags: "hoodie" },
            { ...hoodie, product: 4, attributes: null },
            {
              ...hoodie,
              product: 5,
              variants: [{ name: "Navy / M", attributes: {}, offers: [null] }],
            },
          ],
        },
      }}
      running={false}
    />,
  );

  const cards = screen.getAllByTestId("product-card");
  expect(cards).toHaveLength(1);
  expect(cards[0]).toHaveTextContent("JKU Hoodie");
});

test("keeps product card Add buttons disabled outside ProductActionsProvider", async () => {
  const user = userEvent.setup();
  render(
    <ToolCall
      part={{
        type: "tool-searchProducts",
        toolCallId: "1",
        state: "output-available",
        input: found.input,
        output: found.output,
      }}
      running={false}
    />,
  );

  for (const card of screen.getAllByTestId("product-card"))
    await expandVariants(card, user);

  const buttons = screen.getAllByRole("button", { name: /^Add / });
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) expect(button).toBeDisabled();
});

const compareInput = { products: [1, 2] };

test("shows the comparison view of compareProducts below the trace line", async () => {
  const user = userEvent.setup();
  render(
    <ToolCall
      part={{
        type: "tool-compareProducts",
        toolCallId: "1",
        state: "output-available",
        input: compareInput,
        output: { products: [hoodie, premium] },
      }}
      running={false}
    />,
  );

  expect(
    screen.getByRole("table", { name: "Product comparison" }),
  ).toBeInTheDocument();
  expect(screen.getByTestId("product-compare")).toHaveTextContent("JKU Hoodie");
  expect(screen.queryByTestId("product-card")).not.toBeInTheDocument();
  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({ tool: "compareProducts", input: compareInput });

  await user.click(screen.getByRole("button", { name: /Ran compareProducts/ }));
  expect(await screen.findByText(/"name": "JKU Hoodie"/)).toBeInTheDocument();
});

test.each([
  ["an error", { error: "No product 9. Known: 1–2." }],
  ["a single product", { products: [hoodie] }],
  ["malformed products", { products: [hoodie, { broken: true }] }],
])("shows no comparison for %s", (_, output) => {
  render(
    <ToolCall
      part={{
        type: "tool-compareProducts",
        toolCallId: "1",
        state: "output-available",
        input: compareInput,
        output,
      }}
      running={false}
    />,
  );

  expect(screen.queryByTestId("product-compare")).not.toBeInTheDocument();
  expect(screen.getByTestId("tool-call")).toBeInTheDocument();
});

test("shows no comparison when the tool call failed", () => {
  render(
    <ToolCall
      part={{
        type: "tool-compareProducts",
        toolCallId: "1",
        state: "output-error",
        input: compareInput,
        errorText: "Invalid input",
      }}
      running={false}
    />,
  );

  expect(screen.queryByTestId("product-compare")).not.toBeInTheDocument();
});
