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
import {
  CHAT_ACTIONS_ID,
  ChatActionsSlot,
} from "@/components/chat/actions-slot";
import { Chat } from "@/components/chat/chat";
import { Conversation } from "@/components/chat/conversation";
import { SUGGESTIONS } from "@/components/chat/suggestions";
import { ToolCall, type ToolPart } from "@/components/chat/tool-call";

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

test("renders a big hello world card at the requested font size", async () => {
  const chat = createChat()
    .user("Say hello world")
    .assistant(({ writer }) => {
      writer
        .tool("helloWorld", { input: { size: 72 } })
        .output({ text: "Hello World", size: 72 });
    });
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);

  await user.type(textbox(), "Say hello world{Enter}");

  const card = await waitFor(() => {
    const element = document.querySelector("[data-slot=hello-world-card]");
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });
  expect(card).toHaveTextContent("Hello World");
  expect(card).toHaveStyle({ fontSize: "72px" });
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

test("new chat during a reply stops it and clears the conversation", async () => {
  const chat = createChat()
    .user("Hello")
    .assistant("One two three four five six seven eight");
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: 100 })} />);

  await user.type(textbox(), "Hello{Enter}");
  await screen.findByRole("button", { name: "Stop" });
  await user.click(screen.getByRole("button", { name: "New chat" }));

  expect(
    await screen.findByRole("button", { name: "Send" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("Hello")).not.toBeInTheDocument();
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
