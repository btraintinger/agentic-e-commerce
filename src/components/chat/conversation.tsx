"use client";

import { useChat } from "@ai-sdk/react";
import { isToolUIPart, type ChatTransport, type UIMessage } from "ai";
import { SquarePenIcon } from "lucide-react";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Shop } from "@/agent/shop";
import { CHAT_ACTIONS_ID } from "@/components/chat/actions-slot";
import type { SearchState } from "@/components/chat/hooks/use-search-state";
import { Markdown } from "@/components/chat/markdown";
import { PromptInput } from "@/components/chat/prompt-input";
import { Reasoning } from "@/components/chat/reasoning";
import { Suggestions } from "@/components/chat/suggestions";
import { ToolCall } from "@/components/chat/tool-call";
import { ProductActionsProvider } from "@/components/product/product-actions";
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
  /** Controls rendered in the prompt footer, such as the model selector and thinking switch. */
  tools?: (state: { streaming: boolean }) => ReactNode;
  /** Blocks sending, for example while the model loads. */
  disabled?: boolean;
  /** Status content shown above the input. */
  notice?: ReactNode;
  /** Whether the search model loaded; becomes `data-search-state`. */
  searchState?: SearchState;
  /** The shop that product card Add buttons call directly. */
  shop?: Pick<Shop, "addOffer">;
  /** Called when the user starts a new chat, so the agent forgets the product numbers. */
  onNewChat?: () => void;
};

// The slot is part of the page, not of this component: look it up after each commit.
const subscribeNothing = () => () => {};
const findActionsSlot = () => document.getElementById(CHAT_ACTIONS_ID);
const findNoSlot = () => null;

const retryText = "Sorry, I did not get that. Could you please ask again?";
const failureText = "Something went wrong. Please try again later.";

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
}: {
  part: Part;
  role: UIMessage["role"];
  running: boolean;
}) {
  if (part.type === "text") {
    const isUser = role === "user";
    return (
      <Bubble variant={isUser ? "tinted" : "muted"}>
        <BubbleContent className={isUser ? "whitespace-pre-wrap" : undefined}>
          <Markdown
            streaming={!isUser && running && part.state === "streaming"}
          >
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
    return <ToolCall part={part} running={running} />;
  }
  return null;
}

export function Conversation<UI_MESSAGE extends UIMessage>({
  transport,
  tools,
  disabled = false,
  notice,
  searchState,
  shop,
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
  const [cartError, setCartError] = useState<string>();
  function newChat() {
    void stop();
    clearError();
    setCartError(undefined);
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
  const addToCart = useMemo(
    () =>
      shop
        ? (offerId: string) => {
            const result = shop.addOffer(offerId);
            setCartError("error" in result ? result.error : undefined);
          }
        : undefined,
    [shop],
  );
  const submit = (text: string) => {
    setCartError(undefined);
    void sendMessage({ text });
  };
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
      <ProductActionsProvider add={addToCart} disabled={streaming}>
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
                  if (
                    parts.length === 0 &&
                    (message.role === "user" || running)
                  )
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
                              <BubbleContent>{retryText}</BubbleContent>
                            </Bubble>
                          )}
                          {parts.map((part, partIndex) => (
                            <MessagePart
                              key={partIndex}
                              part={part}
                              role={message.role}
                              running={running}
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
      </ProductActionsProvider>
      {(error || cartError) && (
        <p role="alert" className="text-sm text-destructive">
          {error ? failureText : cartError}
        </p>
      )}
      {notice}
      {messages.length === 0 && (
        <Suggestions disabled={disabled} onSelect={submit} />
      )}
      <PromptInput
        disabled={disabled}
        streaming={streaming}
        onSubmit={submit}
        onStop={() => void stop()}
        tools={tools?.({ streaming })}
      />
    </div>
  );
}
