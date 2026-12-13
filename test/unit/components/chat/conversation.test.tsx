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
import { ModelSelector } from "@/components/chat/model-selector";
import { SUGGESTIONS } from "@/components/chat/suggestions";
import { ThinkingToggle } from "@/components/chat/thinking-toggle";
import {
  expandVariants,
  searchChat,
  textbox,
} from "../../../support/chat-fixtures";

afterEach(cleanup);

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
      tools={({ streaming }) => (
        <>
          <ModelSelector modelId="Scripted model" disabled={streaming} />
          <ThinkingToggle
            thinking={false}
            available
            disabled={streaming}
            onChange={onThinkingChange}
          />
        </>
      )}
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

test("a failed reply says that something went wrong", async () => {
  const user = userEvent.setup();
  const failing = (message: string): ChatTransport<UIMessage> => ({
    sendMessages: () => Promise.reject(new Error(message)),
    reconnectToStream: () => Promise.resolve(null),
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(<Conversation transport={failing("boom")} />);

  await user.type(textbox(), "Hi{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Something went wrong. Please try again later.",
  );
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

test("new chat tells the agent to forget the product numbers", async () => {
  const onNewChat = vi.fn();
  const user = userEvent.setup();
  render(
    <Conversation
      transport={searchChat().transport({ delayMs: undefined })}
      onNewChat={onNewChat}
    />,
  );
  await user.type(textbox(), "Hoodie{Enter}");
  await screen.findByText("I found two hoodies.");

  await user.click(screen.getByTestId("chat-new"));

  expect(onNewChat).toHaveBeenCalledOnce();
});

test("product card Add buttons stay disabled when no shop is provided", async () => {
  const user = userEvent.setup();
  render(
    <Conversation transport={searchChat().transport({ delayMs: undefined })} />,
  );

  await user.type(textbox(), "Hoodie{Enter}");
  for (const card of await screen.findAllByTestId("product-card"))
    await expandVariants(card, user);

  const buttons = screen.getAllByRole("button", { name: /^Add / });
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) expect(button).toBeDisabled();
});
