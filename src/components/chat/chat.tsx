"use client";

import type { ChatTransport, UIMessage } from "ai";
import { Conversation } from "./conversation";
import { LocalChat } from "./local-chat";

type ChatProps<UI_MESSAGE extends UIMessage> = {
  /** Replaces the on-device model, for tests. */
  transport?: ChatTransport<UI_MESSAGE>;
};

export function Chat<UI_MESSAGE extends UIMessage>({
  transport,
}: ChatProps<UI_MESSAGE>) {
  return transport ? (
    <Conversation transport={transport} modelId="Scripted model" />
  ) : (
    <LocalChat />
  );
}
