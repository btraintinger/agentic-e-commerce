"use client";

import { useChat } from "@ai-sdk/react";
import {
  generateId,
  isToolUIPart,
  type ChatTransport,
  type UIMessage,
} from "ai";
import { SquarePenIcon } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Support } from "@/agent/models/support";
import { replies } from "@/agent/replies";
import type { ProductOption } from "@/agent/types";
import { CHAT_ACTIONS_ID } from "@/components/chat/actions-slot";
import { ModelSelector } from "@/components/chat/model-selector";
import { Markdown } from "@/components/chat/markdown";
import { PromptInput } from "@/components/chat/prompt-input";
import { Reasoning } from "@/components/chat/reasoning";
import { Suggestions } from "@/components/chat/suggestions";
import { ThinkingToggle } from "@/components/chat/thinking-toggle";
import { ToolCall } from "@/components/chat/tool-call";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";

type ConversationProps<UI_MESSAGE extends UIMessage> = {
  transport: ChatTransport<UI_MESSAGE>;
  /** The model the chat runs on, shown in the prompt footer. */
  modelId?: string;
  /** What this browser can run, for the model list. */
  support?: Support;
  /** Called when the user picks another model; without it the model cannot be changed. */
  onModelChange?: (id: string) => void;
  /** Whether the model is asked to think; the switch is shown when `onThinkingChange` is set. */
  thinking?: boolean;
  onThinkingChange?: (thinking: boolean) => void;
  /** False when the model cannot think, which disables the switch. */
  thinkingAvailable?: boolean;
  /** Blocks sending, for example while the model loads. */
  disabled?: boolean;
  /** Status content shown above the input. */
  notice?: ReactNode;
  /** Whether the search model of the router loaded; becomes `data-search-state`. */
  searchState?: "loading" | "ready" | "failed";
  /** Puts an option from a card into the cart and returns what to tell the user. */
  onAddOption?: (option: ProductOption) => string;
  /** Called when the user starts a new chat, so the agent forgets the options. */
  onNewChat?: () => void;
};

// The slot is part of the page, not of this component: look it up after each commit.
const subscribeNothing = () => () => {};
const findActionsSlot = () => document.getElementById(CHAT_ACTIONS_ID);
const findNoSlot = () => null;

type Part = UIMessage["parts"][number];

function isVisible(part: Part): boolean {
  switch (part.type) {
    case "text":
      return part.text.trim() !== "";
    case "reasoning":
      return part.state !== "done" || part.text.trim() !== "";
    default:
      return isToolUIPart(part);
  }
}

function MessagePart({
  part,
  role,
  running,
  busy,
  onAdd,
}: {
  part: Part;
  role: UIMessage["role"];
  running: boolean;
  /** The chat is streaming, so no card may add. */
  busy: boolean;
  onAdd?: (option: ProductOption) => void;
}) {
  if (part.type === "text") {
    if (role === "user") {
      return (
        <Bubble variant="tinted">
          <BubbleContent className="whitespace-pre-wrap">
            <Markdown>{part.text.trim()}</Markdown>
          </BubbleContent>
        </Bubble>
      );
    }
    return (
      <Bubble variant="muted">
        <BubbleContent>
          <Markdown streaming={running && part.state === "streaming"}>
            {part.text.trim()}
          </Markdown>
        </BubbleContent>
      </Bubble>
    );
  }
  if (part.type === "reasoning") {
    return (
      <Reasoning
        text={part.text}
        running={running && part.state === "streaming"}
      />
    );
  }
  if (isToolUIPart(part)) {
    return <ToolCall part={part} running={running} onAdd={onAdd} busy={busy} />;
  }
  return null;
}

export function Conversation<UI_MESSAGE extends UIMessage>({
  transport,
  modelId,
  support,
  onModelChange,
  thinking = false,
  onThinkingChange,
  thinkingAvailable = true,
  disabled = false,
  notice,
  searchState,
  onAddOption,
  onNewChat,
}: ConversationProps<UI_MESSAGE>) {
  const {
    messages,
    sendMessage,
    status,
    stop,
    error,
    setMessages,
    clearError,
  } = useChat<UI_MESSAGE>({ transport, onError: console.error });
  function newChat() {
    void stop();
    clearError();
    setMessages([]);
    onNewChat?.();
  }
  const actionsSlot = useSyncExternalStore(
    subscribeNothing,
    findActionsSlot,
    findNoSlot,
  );
  const streaming = status === "submitted" || status === "streaming";
  const newChatButton = (
    <Button
      type="button"
      variant="outline"
      data-testid="chat-new"
      disabled={streaming || (messages.length === 0 && !error)}
      onClick={newChat}
    >
      <SquarePenIcon />
      New chat
    </Button>
  );
  // A click on a card answers like the agent does, without asking the model.
  const addOption = onAddOption
    ? (option: ProductOption) => {
        const text = onAddOption(option);
        setMessages((current) => [
          ...current,
          {
            id: generateId(),
            role: "assistant",
            parts: [{ type: "text", text }],
          } as UI_MESSAGE,
        ]);
      }
    : undefined;
  const last = messages.at(-1);
  const waiting =
    streaming &&
    (last?.role !== "assistant" || !last.parts.some((part) => isVisible(part)));

  return (
    <div
      data-testid="chat"
      data-model-ready={!disabled}
      data-busy={streaming}
      data-search-state={searchState}
      className="flex size-full min-h-0 flex-col gap-4"
    >
      {actionsSlot ? (
        createPortal(newChatButton, actionsSlot)
      ) : (
        <div className="flex justify-end">{newChatButton}</div>
      )}
      <MessageScrollerProvider
        defaultScrollPosition="end"
        scrollPreviousItemPeek={64}
      >
        <MessageScroller>
          <MessageScrollerViewport aria-label="Conversation">
            <MessageScrollerContent aria-busy={streaming}>
              {messages.length === 0 && (
                <p className="m-auto text-center text-sm text-muted-foreground">
                  Ask the shopping assistant a question.
                </p>
              )}
              {messages.map((message, index) => {
                const parts = message.parts.filter((part) => isVisible(part));
                const running = streaming && index === messages.length - 1;
                // A finished answer with nothing to show still says something.
                if (parts.length === 0 && (message.role === "user" || running))
                  return null;
                const isUser = message.role === "user";
                return (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={isUser}
                  >
                    <Message
                      align={isUser ? "end" : "start"}
                      data-testid="chat-entry"
                      data-role={message.role}
                    >
                      <MessageContent>
                        {parts.length === 0 && (
                          <Bubble variant="muted">
                            <BubbleContent>{replies.retry}</BubbleContent>
                          </Bubble>
                        )}
                        {parts.map((part, partIndex) => (
                          <MessagePart
                            key={partIndex}
                            part={part}
                            role={message.role}
                            running={running}
                            busy={streaming}
                            onAdd={addOption}
                          />
                        ))}
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                );
              })}
              {waiting && (
                <MessageScrollerItem scrollAnchor={false}>
                  <Marker role="status">
                    <MarkerIcon>
                      <Spinner />
                    </MarkerIcon>
                    <MarkerContent>Waiting for the model…</MarkerContent>
                  </Marker>
                </MessageScrollerItem>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {replies.failure}
        </p>
      )}
      {notice}
      {messages.length === 0 && (
        <Suggestions
          disabled={disabled}
          onSelect={(text) => void sendMessage({ text })}
        />
      )}
      <PromptInput
        disabled={disabled}
        streaming={streaming}
        onSubmit={(text) => void sendMessage({ text })}
        onStop={() => void stop()}
        tools={
          <>
            <ModelSelector
              modelId={modelId}
              support={support}
              onModelChange={onModelChange}
              disabled={streaming}
            />
            {onThinkingChange && (
              <ThinkingToggle
                thinking={thinking}
                available={thinkingAvailable}
                disabled={streaming}
                onChange={onThinkingChange}
              />
            )}
          </>
        }
      />
    </div>
  );
}
