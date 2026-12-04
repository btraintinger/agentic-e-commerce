import type { ModelMessage } from "ai";

/** Earlier user messages, with their replies, that the model still sees. */
const historyTurns = 2;

/** A tool call the way @browser-ai/web-llm asks the model to write it. */
export const formatToolCall = (name: string, args: unknown) =>
  `\`\`\`tool_call\n${JSON.stringify({ name, arguments: args })}\n\`\`\``;

export function lastUserText(messages: ModelMessage[]): string {
  const content = messages
    .filter(({ role }) => role === "user")
    .at(-1)?.content;
  if (typeof content === "string") return content;
  return (content ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ");
}

/** Keeps the current user message and the last turns before it. */
export function recentMessages(messages: ModelMessage[]): ModelMessage[] {
  const userIndexes = messages.flatMap(({ role }, index) =>
    role === "user" ? [index] : [],
  );
  return messages
    .slice(userIndexes.at(-(historyTurns + 1)) ?? 0)
    .filter(({ role }) => role !== "tool")
    .map(showToolCalls);
}

// @browser-ai/web-llm sends earlier tool results to the model but not the
// calls, so the model starts to write results itself. Show it the calls, in the
// provider's own format. The instructions hold the resulting state.
function showToolCalls(message: ModelMessage): ModelMessage {
  if (message.role !== "assistant" || typeof message.content === "string")
    return message;
  const calls = message.content.filter((part) => part.type === "tool-call");
  if (calls.length === 0)
    return {
      role: "assistant",
      content: message.content.filter(({ type }) => type !== "reasoning"),
    };
  const text = calls
    .map(({ toolName, input }) => formatToolCall(toolName, input))
    .join("\n");
  return { role: "assistant", content: text };
}
