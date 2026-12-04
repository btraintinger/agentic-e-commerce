"use client";

import { useChat } from "@ai-sdk/react";
import { doesBrowserSupportWebLLM } from "@browser-ai/web-llm";
import { useQueryClient } from "@tanstack/react-query";
import {
  DirectChatTransport,
  extractReasoningMiddleware,
  generateId,
  generateText,
  getToolName,
  isToolUIPart,
  simulateStreamingMiddleware,
  wrapLanguageModel,
} from "ai";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type SubmitEvent,
} from "react";
import { createShoppingAgent, type ShopMessage } from "@/agent/agent";
import { loadIntents } from "@/agent/router";
import { replies } from "@/agent/replies";
import type { ProductOption, ToolReply } from "@/agent/types";
import { useCart } from "@/components/cart-provider";
import { createChatModel, isModelLost } from "@/components/chat-model";
import { formatCents } from "@/components/format";
import { useTRPC } from "@/trpc/client";

const noSubscription = () => () => {};

type LoadState = "loading" | "ready" | "failed";

export function Chat() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { lines, add, remove, setQuantity, clear } = useCart();
  const [progress, setProgress] = useState<string | null>(null);
  const [modelState, setModelState] = useState<LoadState>("loading");
  const [modelLost, setModelLost] = useState(false);
  const [searchState, setSearchState] = useState<LoadState>("loading");
  // Node.js also has a global navigator (without gpu), so check only in the browser.
  const supported = useSyncExternalStore(
    noSubscription,
    doesBrowserSupportWebLLM,
    () => true,
  );
  const [model] = useState(() =>
    wrapLanguageModel({
      model: createChatModel(
        (report) => setProgress(report.progress < 1 ? report.text : null),
        () => setModelLost(true),
      ),
      // Streaming in @browser-ai/web-llm 3.0.4 loops forever when the fence
      // that closes a tool call arrives in several chunks.
      middleware: [
        simulateStreamingMiddleware(),
        // Qwen3 writes an empty think block even when thinking is off.
        extractReasoningMiddleware({ tagName: "think" }),
      ],
    }),
  );
  // The cart controls read the latest state through a ref, so one agent is enough.
  const [shop] = useState(() =>
    createShoppingAgent(model, trpc, queryClient, {
      lines,
      add,
      remove,
      setQuantity,
      clear,
    }),
  );
  const [transport] = useState(
    () => new DirectChatTransport({ agent: shop.agent }),
  );
  const { messages, sendMessage, setMessages, status, error } =
    useChat<ShopMessage>({ transport, onError: console.error });
  const [input, setInput] = useState("");
  const busy = status === "submitted" || status === "streaming";
  const blocked = busy || modelState !== "ready";

  const started = useRef(false);
  useEffect(() => {
    if (!supported || started.current) return;
    started.current = true;
    generateText({ model, prompt: "Hi", maxOutputTokens: 1 }).then(
      () => setModelState("ready"),
      (loadError: unknown) => {
        console.error(loadError);
        setProgress(null);
        setModelState("failed");
      },
    );
    loadIntents().then(
      () => setSearchState("ready"),
      (loadError: unknown) => {
        console.error(loadError);
        setSearchState("failed");
      },
    );
  }, [model, supported]);

  function send(event: SubmitEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || blocked) return;
    setInput("");
    setModelLost(false);
    void sendMessage({ text });
  }

  function pick(option: ProductOption) {
    const text = shop.addOption(option);
    setMessages((current) => [
      ...current,
      { id: generateId(), role: "assistant", parts: [{ type: "text", text }] },
    ]);
  }

  function startNew() {
    shop.reset();
    setMessages([]);
  }

  return (
    <section
      data-testid="chat"
      data-model-ready={modelState === "ready"}
      data-search-state={searchState}
      data-busy={busy}
      className="flex min-h-[70vh] flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Chat</h2>
        <button
          type="button"
          data-testid="chat-new"
          className="rounded-md border px-3 py-1 text-sm disabled:opacity-50"
          disabled={busy || messages.length === 0}
          onClick={startNew}
        >
          New
        </button>
      </div>
      {!supported && (
        <p className="text-sm text-destructive">
          Your browser does not support WebGPU, so the chat model cannot run
          here.
        </p>
      )}
      <ol
        data-testid="chat-log"
        className="flex flex-1 flex-col gap-3 overflow-y-auto"
      >
        {messages.map((message, index) => (
          <li
            key={message.id || index}
            data-testid="chat-entry"
            data-role={message.role}
            className={
              message.role === "user"
                ? "self-end rounded-lg bg-muted px-3 py-2 text-sm"
                : "self-start text-sm"
            }
          >
            <Entry
              message={message}
              busy={busy}
              streaming={busy && index === messages.length - 1}
              onPick={pick}
            />
          </li>
        ))}
        {error && (
          <li className="text-sm text-destructive">
            {modelLost || isModelLost(error)
              ? replies.modelLost
              : replies.failure}
          </li>
        )}
        {modelState === "failed" && (
          <li className="text-sm text-destructive">
            The model could not be loaded.
          </li>
        )}
        {progress !== null && (
          <li className="text-sm text-muted-foreground">
            Loading model: {progress}
          </li>
        )}
        {supported && searchState === "loading" && (
          <li className="text-sm text-muted-foreground">
            Loading search model…
          </li>
        )}
        {searchState === "failed" && (
          <li className="text-sm text-muted-foreground">
            The search model could not be loaded. Only exact words are found.
          </li>
        )}
        {busy && <li className="text-sm text-muted-foreground">Thinking…</li>}
      </ol>
      <form onSubmit={send} className="flex gap-2">
        <input
          data-testid="chat-input"
          className="flex-1 rounded-md border px-3 py-2 text-sm"
          placeholder="e.g. I need a rain jacket for men under €150"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={!supported}
        />
        <button
          type="submit"
          data-testid="chat-send"
          className="rounded-md border px-4 py-2 text-sm disabled:opacity-50"
          disabled={!supported || blocked || !input.trim()}
        >
          Send
        </button>
      </form>
    </section>
  );
}

interface EntryProps {
  message: ShopMessage;
  busy: boolean;
  streaming: boolean;
  onPick: (option: ProductOption) => void;
}

function Entry({ message, busy, streaming, onPick }: EntryProps) {
  const calls = message.parts.filter(isToolUIPart);
  const text = message.parts
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
    .trim();

  if (calls.length === 0) {
    if (!text && streaming) return null;
    return <p>{text || replies.retry}</p>;
  }

  return calls.map((call) => {
    const output =
      call.state === "output-available"
        ? (call.output as ToolReply)
        : undefined;
    const failed = call.state === "output-error";
    return (
      <div key={call.toolCallId}>
        {(output ?? failed) && <p>{output ? output.text : replies.retry}</p>}
        {output?.options && (
          <ol className="mt-2 flex flex-col gap-1">
            {output.options.map((option) => (
              <li key={option.offerId}>
                <button
                  type="button"
                  data-testid="product-card"
                  className="w-full rounded-md border px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                  disabled={busy}
                  onClick={() => onPick(option)}
                >
                  <span className="font-medium">No. {option.number}</span>{" "}
                  {option.name} · {option.variantName} ·{" "}
                  {formatCents(option.price)}
                </button>
              </li>
            ))}
          </ol>
        )}
        <details className="mt-1 text-xs text-muted-foreground">
          <summary>Tool call</summary>
          <pre data-testid="tool-call" className="whitespace-pre-wrap">
            {JSON.stringify(
              {
                tool: getToolName(call),
                input: output ? output.input : call.input,
                ...(failed ? { error: call.errorText } : {}),
              },
              null,
              2,
            )}
          </pre>
        </details>
      </div>
    );
  });
}
