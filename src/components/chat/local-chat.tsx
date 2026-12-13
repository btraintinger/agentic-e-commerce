"use client";

import {
  DirectChatTransport,
  type ChatTransport,
  type LanguageModel,
  type UIMessage,
} from "ai";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { createShoppingAgent } from "@/agent/agent";
import { findModel } from "@/agent/models/catalog";
import {
  readSavedModelId,
  readSavedThinking,
  saveModelId,
  saveThinking,
} from "@/agent/models/preference";
import { setThinking } from "@/agent/models/session";
import { initialModelId } from "@/agent/models/support";
import { createShop } from "@/agent/shop";
import {
  useCartControls,
  useProductNumbers,
} from "@/components/cart/cart-provider";
import { Conversation } from "@/components/chat/conversation";
import { useModelLoad } from "@/components/chat/hooks/use-model-load";
import { useSearchState } from "@/components/chat/hooks/use-search-state";
import { useSupport } from "@/components/chat/hooks/use-support";
import { Notice, SearchNotice } from "@/components/chat/load-notice";
import { ModelSelector } from "@/components/chat/model-selector";
import { ThinkingToggle } from "@/components/chat/thinking-toggle";
import { useTRPC } from "@/trpc/client";

function useShop(model: LanguageModel | undefined) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const controls = useCartControls();
  const numbers = useProductNumbers();
  // The shop outlives the model: a switch keeps the product numbers.
  const shop = useMemo(
    () => createShop(trpc, queryClient, controls, numbers),
    [trpc, queryClient, controls, numbers],
  );
  const transport = useMemo(
    () =>
      model
        ? new DirectChatTransport({ agent: createShoppingAgent(model, shop) })
        : undefined,
    [model, shop],
  );
  return { shop, transport };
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
  const currentModel = modelId ? findModel(modelId) : undefined;
  const [thinking, setThinkingState] = useState(readSavedThinking);
  const load = useModelLoad(modelId);

  useEffect(() => {
    setThinking(thinking);
  }, [thinking]);

  const searchState = useSearchState(modelId !== undefined);
  const { shop, transport } = useShop(
    load.status === "ready" ? load.model : undefined,
  );

  function changeModel(id: string) {
    if (!modelId || id === modelId) return;
    saveModelId(id);
    setChosen(id);
  }

  function changeThinking(on: boolean) {
    saveThinking(on);
    setThinkingState(on);
  }

  return (
    <Conversation
      transport={transport ?? loadingTransport}
      searchState={searchState}
      shop={shop}
      onNewChat={shop.reset}
      disabled={!modelId || load.status !== "ready"}
      tools={({ streaming }) => (
        <>
          <ModelSelector
            modelId={modelId}
            support={support}
            onModelChange={changeModel}
            disabled={streaming}
          />
          <ThinkingToggle
            thinking={thinking}
            available={currentModel?.thinking ?? false}
            disabled={streaming}
            onChange={changeThinking}
          />
        </>
      )}
      notice={
        modelId ? (
          <>
            <Notice load={load} label={currentModel?.label ?? modelId} />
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
