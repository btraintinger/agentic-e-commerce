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
import type { ChatTransport, UIMessage } from "ai";
import { createChat } from "@shadcn/helpers/ai-sdk";
import { afterEach, expect, test, vi } from "vitest";
import {
  CHAT_ACTIONS_ID,
  ChatActionsSlot,
} from "@/components/chat/actions-slot";
import { Chat } from "@/components/chat/chat";
import { Conversation } from "@/components/chat/conversation";
import { SUGGESTIONS } from "@/components/chat/suggestions";
import { ToolCall, type ToolPart } from "@/components/chat/tool-call";
import type { ProductOption, ToolReply } from "@/agent/types";
import { replies } from "@/agent/replies";

afterEach(cleanup);

function textbox() {
  return screen.getByRole("textbox", { name: "Message" });
}

test("streams a reply and swaps send for stop meanwhile", async () => {
  const chat = createChat()
    .user("Hello")
    .assistant("One two three four five six");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: 100 })} />);

  await user.type(textbox(), "Hello{Enter}");

  expect(await screen.findByRole("button", { name: "Stop" })).toBeEnabled();
  expect(
    screen.queryByRole("button", { name: "Send" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Hello")).toBeInTheDocument();
  expect(
    screen.getByLabelText("Conversation").querySelector("[aria-busy]"),
  ).toHaveAttribute("aria-busy", "true");

  await waitFor(() => expect(document.body).toHaveTextContent("One"));
  expect(document.body).not.toHaveTextContent("six");

  await waitFor(() =>
    expect(screen.getByText("One two three four five six")).toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled(),
  );
  expect(
    screen.queryByRole("button", { name: "Stop" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByLabelText("Conversation").querySelector("[aria-busy]"),
  ).toHaveAttribute("aria-busy", "false");
});

test("the stop button ends the reply and brings send back", async () => {
  const chat = createChat()
    .user("Hello")
    .assistant("One two three four five six seven eight nine ten");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: 200 })} />);

  await user.type(textbox(), "Hello{Enter}");
  await user.click(await screen.findByRole("button", { name: "Stop" }));

  expect(await screen.findByRole("button", { name: "Send" })).toBeDisabled();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(document.body).not.toHaveTextContent("ten");
});

test("send needs text, and Shift+Enter adds a line break while Enter sends", async () => {
  const chat = createChat().user("a\nb").assistant("Done");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  const input = textbox();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  await user.type(input, "a{Shift>}{Enter}{/Shift}b");
  expect(input).toHaveValue("a\nb");
  expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  expect(screen.queryByText("Done")).not.toBeInTheDocument();

  await user.keyboard("{Enter}");
  expect(await screen.findByText("Done")).toBeInTheDocument();
  expect(input).toHaveValue("");
});

test("the send button submits the message", async () => {
  const chat = createChat().user("Hi").assistant("Hello there");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  await user.type(textbox(), "Hi");
  await user.click(screen.getByRole("button", { name: "Send" }));

  expect(await screen.findByText("Hello there")).toBeInTheDocument();
});

test("shows thinking in the reasoning line, open while it streams and closed after", async () => {
  const chat = createChat()
    .user("Hello")
    .assistant(({ writer }) => {
      writer.reasoning("secret deliberation");
      writer.text("The answer");
    });
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: 150 })} />);

  await user.type(textbox(), "Hello{Enter}");

  const reasoning = await waitFor(() => {
    const element = document.querySelector<HTMLElement>("[data-slot=trace]");
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });
  await waitFor(() => expect(reasoning).toHaveTextContent("Thinking"));
  await waitFor(() => expect(reasoning).toHaveTextContent("secret"));
  expect(reasoning).toHaveTextContent("Thinking");

  await waitFor(() => expect(screen.getByText("The answer")).toBeVisible());
  await waitFor(() => expect(reasoning).toHaveTextContent("Thought"));
  await waitFor(() => expect(reasoning).not.toHaveTextContent("secret"));

  await user.click(within(reasoning).getByRole("button", { name: /Thought/ }));
  await waitFor(() =>
    expect(reasoning).toHaveTextContent("secret deliberation"),
  );
});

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

test("starter suggestions fill an empty conversation and send on click", async () => {
  const chat = createChat().user(SUGGESTIONS[1]).assistant("A mug, perhaps.");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  const suggestions = screen.getByRole("group", { name: "Suggestions" });
  expect(within(suggestions).getAllByRole("button")).toHaveLength(
    SUGGESTIONS.length,
  );

  await user.click(
    within(suggestions).getByRole("button", { name: SUGGESTIONS[1] }),
  );

  expect(await screen.findByText("A mug, perhaps.")).toBeInTheDocument();
  expect(screen.getByText(SUGGESTIONS[1])).toBeInTheDocument();
  expect(
    screen.queryByRole("group", { name: "Suggestions" }),
  ).not.toBeInTheDocument();
});

test("a scripted chat shows its model and cannot switch it", () => {
  const chat = createChat().user("x").assistant("y");
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  const selector = screen.getByRole("button", { name: "Model" });
  expect(selector).toHaveTextContent("Scripted model");
  expect(selector).toBeDisabled();
});

test("the new chat button is disabled when empty and clears the conversation", async () => {
  const chat = createChat().user("Hello").assistant("Hi there");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: 0 })} />);

  const newChat = screen.getByRole("button", { name: "New chat" });
  expect(newChat).toBeDisabled();

  await user.type(textbox(), "Hello{Enter}");
  await screen.findByText("Hi there");
  expect(newChat).toBeEnabled();

  await user.click(newChat);
  expect(screen.queryByText("Hi there")).not.toBeInTheDocument();
  expect(screen.queryByText("Hello")).not.toBeInTheDocument();
  expect(newChat).toBeDisabled();
  expect(
    screen.getByText("Ask the shopping assistant a question."),
  ).toBeInTheDocument();
});

test("new chat is disabled while a reply streams", async () => {
  const chat = createChat()
    .user("Hello")
    .assistant("One two three four five six seven eight");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: 100 })} />);

  await user.type(textbox(), "Hello{Enter}");
  await screen.findByRole("button", { name: "Stop" });
  expect(screen.getByRole("button", { name: "New chat" })).toBeDisabled();

  await screen.findByText("One two three four five six seven eight");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "New chat" })).toBeEnabled(),
  );
});

test("the cards of an older answer cannot add while a new reply streams", async () => {
  const chat = createChat()
    .user("Hoodie")
    .assistant(({ writer }) => {
      writer.tool("searchProducts", { input: found.input }).output(found);
    })
    .user("Thanks")
    .assistant("One two three four five six seven eight");
  const user = userEvent.setup();
  render(
    <Conversation
      transport={chat.transport({ delayMs: 100 })}
      onAddOption={() => "ok"}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  await waitFor(() =>
    expect(screen.getAllByTestId("product-card")).toHaveLength(2),
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled(),
  );

  await user.type(textbox(), "Thanks{Enter}");
  await screen.findByRole("button", { name: "Stop" });

  for (const button of screen.getAllByRole("button", { name: /^Add / }))
    expect(button).toBeDisabled();
});

test("the new chat button moves into the page header slot when there is one", () => {
  const chat = createChat().user("Hello").assistant("Hi there");
  render(
    <>
      <ChatActionsSlot />
      <Chat transport={chat.transport({ delayMs: 0 })} />
    </>,
  );

  const slot = document.getElementById(CHAT_ACTIONS_ID);
  expect(slot).not.toBeNull();
  expect(
    within(slot as HTMLElement).getByRole("button", { name: "New chat" }),
  ).toBeInTheDocument();
});

test("the thinking switch is locked while an answer streams, like the model lists", async () => {
  const chat = createChat().user("Hello").assistant("One two three four five");
  const onThinkingChange = vi.fn();
  const user = userEvent.setup();
  render(
    <Conversation
      transport={chat.transport({ delayMs: 100 })}
      modelId="Scripted model"
      thinking={false}
      onThinkingChange={onThinkingChange}
    />,
  );
  const toggle = screen.getByRole("button", { name: "Thinking" });
  expect(toggle).not.toHaveAttribute("aria-disabled", "true");

  await user.type(textbox(), "Hello{Enter}");
  await screen.findByRole("button", { name: "Stop" });

  expect(toggle).toHaveAttribute("aria-disabled", "true");
  await user.click(toggle);
  expect(onThinkingChange).not.toHaveBeenCalled();

  await waitFor(() =>
    expect(toggle).not.toHaveAttribute("aria-disabled", "true"),
  );
  await user.click(toggle);
  expect(onThinkingChange).toHaveBeenCalledWith(true);
});

const option = (
  number: number,
  name: string,
  price: number,
): ProductOption => ({
  number,
  productId: `p${number}`,
  offerId: `o${number}`,
  name,
  variantName: "Navy / M",
  price,
});

const found: ToolReply = {
  text: replies.found(2, "hoodie"),
  input: { query: "hoodie", maxPriceEur: 60 },
  options: [
    option(1, "JKU Hoodie", 4900),
    option(2, "JKU Hoodie Premium", 5900),
  ],
};

function searchChat() {
  return createChat()
    .user("Hoodie")
    .assistant(({ writer }) => {
      writer.tool("searchProducts", { input: found.input }).output(found);
    });
}

test("a tool reply is the answer, with the trace and a card for each option", async () => {
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      onAddOption={() => ""}
    />,
  );

  await user.type(textbox(), "Hoodie{Enter}");

  expect(await screen.findByText(found.text)).toBeInTheDocument();
  const entries = screen.getAllByTestId("chat-entry");
  expect(entries.map((entry) => entry.dataset.role)).toEqual([
    "user",
    "assistant",
  ]);
  // Origin's e2e driver reads the call from this element.
  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({ tool: "searchProducts", input: found.input });
  const cards = screen.getAllByTestId("product-card");
  expect(cards).toHaveLength(2);
  expect(cards[1]).toHaveTextContent("2");
  expect(cards[1]).toHaveTextContent("JKU Hoodie Premium");
  expect(cards[1]).toHaveTextContent("Navy / M");
  expect(cards[1]).toHaveTextContent("€59.00");
  expect(
    screen.getByRole("button", { name: /Ran searchProducts/ }),
  ).toBeInTheDocument();
});

test("the Add button of a card adds the option and answers in the conversation", async () => {
  const onAddOption = vi.fn(
    () => "Added 1 × JKU Hoodie (Navy / M) to your cart.",
  );
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      onAddOption={onAddOption}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  const [card] = await screen.findAllByTestId("product-card");

  await user.click(within(card).getByRole("button", { name: /Add/ }));

  expect(onAddOption).toHaveBeenCalledWith(found.options?.[0]);
  expect(
    await screen.findByText("Added 1 × JKU Hoodie (Navy / M) to your cart."),
  ).toBeInTheDocument();
  const entries = screen.getAllByTestId("chat-entry");
  expect(entries.at(-1)).toHaveAttribute("data-role", "assistant");
});

test("a card cannot add while the chat is busy", () => {
  const part: ToolPart = {
    type: "tool-searchProducts",
    toolCallId: "1",
    state: "output-available",
    input: found.input,
    output: found,
  };
  const onAdd = vi.fn();
  const { rerender } = render(
    <ToolCall part={part} running onAdd={onAdd} busy />,
  );
  for (const button of screen.getAllByRole("button", { name: /Add/ }))
    expect(button).toBeDisabled();

  rerender(<ToolCall part={part} running={false} onAdd={onAdd} />);
  for (const button of screen.getAllByRole("button", { name: /Add/ }))
    expect(button).toBeEnabled();
});

test("a failed shop tool says to ask again", () => {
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

  expect(screen.getByText(replies.retry)).toBeInTheDocument();
  expect(
    JSON.parse(screen.getByTestId("tool-call").dataset.call ?? ""),
  ).toEqual({
    tool: "searchProducts",
    input: found.input,
    error: "Invalid input",
  });
});

test("a failed reply says that something went wrong", async () => {
  const user = userEvent.setup();
  const failing = (message: string): ChatTransport<UIMessage> => ({
    sendMessages: () => Promise.reject(new Error(message)),
    reconnectToStream: () => Promise.resolve(null),
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(<Conversation transport={failing("boom")} />);

  await user.type(textbox(), "Hi{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(replies.failure);
});

test("the chat root tells that the model and the search model are not ready yet", () => {
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      disabled
      searchState="loading"
    />,
  );

  const root = screen.getByTestId("chat");
  expect(root).toHaveAttribute("data-model-ready", "false");
  expect(root).toHaveAttribute("data-search-state", "loading");
  expect(root).toHaveAttribute("data-busy", "false");
});

test("the chat root is busy while a reply is on its way", async () => {
  const user = userEvent.setup();
  render(
    <Conversation
      transport={createChat()
        .user("Hello")
        .assistant("One two three four five six")
        .transport({ delayMs: 100 })}
      searchState="ready"
    />,
  );
  const root = screen.getByTestId("chat");
  expect(root).toHaveAttribute("data-model-ready", "true");
  expect(root).toHaveAttribute("data-busy", "false");

  await user.type(textbox(), "Hello{Enter}");
  await waitFor(() => expect(root).toHaveAttribute("data-busy", "true"));
  await waitFor(() => expect(root).toHaveAttribute("data-busy", "false"));
});

test("new chat tells the agent to forget the options", async () => {
  const onNewChat = vi.fn();
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      onNewChat={onNewChat}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  await screen.findByText(found.text);

  await user.click(screen.getByTestId("chat-new"));

  expect(onNewChat).toHaveBeenCalledOnce();
});
