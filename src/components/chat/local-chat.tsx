"use client";

import {
  DirectChatTransport,
  type ChatTransport,
  type LanguageModel,
  type UIMessage,
} from "ai";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { createShopSession, createShoppingAgent } from "@/agent/agent";
import { openModel, setThinking } from "@/agent/models/session";
import { findModel } from "@/agent/models/catalog";
import {
  readSavedModelId,
  readSavedThinking,
  saveModelId,
  saveThinking,
} from "@/agent/models/preference";
import { initialModelId } from "@/agent/models/support";
import { loadIntents } from "@/agent/router";
import { useCart } from "@/components/cart/cart-provider";
import { useTRPC } from "@/trpc/client";
import { Conversation } from "./conversation";
import { useSupport } from "./use-support";

type Load =
  | { status: "loading"; progress: number; text: string }
  | { status: "ready"; model: LanguageModel }
  | { status: "failed"; message: string };

function Notice({ load, label }: { load: Load; label: string }) {
  if (load.status === "ready") return null;
  if (load.status === "failed") {
    return (
      <p role="alert" className="text-sm text-destructive">
        The model could not be loaded: {load.message}
      </p>
    );
  }
  const percent = Math.round(load.progress * 100);
  return (
    <div className="flex flex-col gap-1 text-sm text-muted-foreground">
      <span>
        Loading {label} ({percent}%).{" "}
        {load.text || "Starting the model worker…"}
      </span>
      <div
        role="progressbar"
        aria-label="Model download"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full bg-primary transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function SearchNotice({ state }: { state: SearchState }) {
  if (state === "ready") return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {state === "loading"
        ? "Loading the search model…"
        : "The search model could not be loaded. Only exact words are found."}
    </p>
  );
}

function useShop(model: LanguageModel | undefined) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { controls } = useCart();
  // The session outlives the model: a switch keeps the options the cards show.
  const session = useMemo(
    () => createShopSession(trpc, queryClient, controls),
    [trpc, queryClient, controls],
  );
  return useMemo(() => {
    if (!model) return undefined;
    const shop = createShoppingAgent(
      model,
      trpc,
      queryClient,
      controls,
      session,
    );
    return { shop, transport: new DirectChatTransport({ agent: shop.agent }) };
  }, [model, trpc, queryClient, controls, session]);
}

type SearchState = "loading" | "ready" | "failed";

/** Loads the search model of the router once, as soon as the chat can run. */
function useSearchState(start: boolean): SearchState {
  const [state, setState] = useState<SearchState>("loading");
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    loadIntents().then(
      () => setState("ready"),
      (error: unknown) => {
        console.error(error);
        setState("failed");
      },
    );
  }, [start]);
  return state;
}

// Stands in while a model loads; the input is disabled, so it is never used.
const loadingTransport: ChatTransport<UIMessage> = {
  sendMessages: () => Promise.reject(new Error("The model is still loading.")),
  reconnectToStream: () => Promise.resolve(null),
};

export function LocalChat() {
  const support = useSupport();
  const [chosen, setChosen] = useState<string>();
  const initial = useMemo(
    () => (support ? initialModelId(readSavedModelId(), support) : undefined),
    [support],
  );
  const modelId = chosen ?? initial;
  const [thinking, setThinkingState] = useState(readSavedThinking);
  const [load, setLoad] = useState<Load>({
    status: "loading",
    progress: 0,
    text: "",
  });

  useEffect(() => {
    if (!modelId) return;
    let active = true;
    openModel(modelId, (progress, text) => {
      if (active) setLoad({ status: "loading", progress, text });
    }).then(
      (model) => {
        if (active) setLoad({ status: "ready", model });
      },
      (error: unknown) => {
        if (active) {
          setLoad({
            status: "failed",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [modelId]);

  useEffect(() => {
    setThinking(thinking);
  }, [thinking]);

  const searchState = useSearchState(modelId !== undefined);
  const shopChat = useShop(load.status === "ready" ? load.model : undefined);

  function changeModel(id: string) {
    if (!modelId || id === modelId) return;
    saveModelId(id);
    setLoad({ status: "loading", progress: 0, text: "" });
    setChosen(id);
  }

  function changeThinking(on: boolean) {
    saveThinking(on);
    setThinkingState(on);
  }

  return (
    <Conversation
      transport={shopChat?.transport ?? loadingTransport}
      searchState={searchState}
      onAddOption={shopChat?.shop.addOption}
      onNewChat={shopChat?.shop.reset}
      modelId={modelId}
      support={support}
      onModelChange={changeModel}
      thinking={thinking}
      onThinkingChange={changeThinking}
      thinkingAvailable={
        modelId ? (findModel(modelId)?.thinking ?? false) : false
      }
      disabled={!modelId || load.status !== "ready"}
      notice={
        modelId ? (
          <>
            <Notice load={load} label={findModel(modelId)?.label ?? modelId} />
            <SearchNotice state={searchState} />
          </>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Checking this browser…
          </p>
        )
      }
    />
  );
}
