"use client";

import type { ChatTransport, UIMessage } from "ai";
import { Conversation } from "@/components/chat/conversation";
import { LocalChat } from "@/components/chat/local-chat";
import { ModelSelector } from "@/components/chat/model-selector";

type ChatProps<UI_MESSAGE extends UIMessage> = {
  /** Replaces the on-device model, for tests. */
  transport?: ChatTransport<UI_MESSAGE>;
};

export function Chat<UI_MESSAGE extends UIMessage>({
  transport,
}: ChatProps<UI_MESSAGE>) {
  return transport ? (
    <Conversation
      transport={transport}
      tools={({ streaming }) => (
        <ModelSelector modelId="Scripted model" disabled={streaming} />
      )}
    />
  ) : (
    <LocalChat />
  );
}
