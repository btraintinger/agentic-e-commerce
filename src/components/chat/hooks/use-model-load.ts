"use client";

import type { LanguageModel } from "ai";
import { useEffect, useState } from "react";
import { openModel } from "@/agent/models/session";

export type ModelLoad =
  | { status: "loading"; progress: number; text: string }
  | { status: "ready"; model: LanguageModel }
  | { status: "failed"; message: string };

const INITIAL_LOAD: ModelLoad = { status: "loading", progress: 0, text: "" };

/** Loads the chosen browser model and reports progress, readiness, or failure. */
export function useModelLoad(modelId: string | undefined): ModelLoad {
  const [entry, setEntry] = useState<{
    id: string | undefined;
    load: ModelLoad;
  }>({ id: modelId, load: INITIAL_LOAD });

  if (entry.id !== modelId) {
    setEntry({ id: modelId, load: INITIAL_LOAD });
  }

  useEffect(() => {
    if (!modelId) return;
    let active = true;
    openModel(modelId, (progress, text) => {
      if (active)
        setEntry({ id: modelId, load: { status: "loading", progress, text } });
    }).then(
      (model) => {
        if (active) setEntry({ id: modelId, load: { status: "ready", model } });
      },
      (error: unknown) => {
        if (active) {
          setEntry({
            id: modelId,
            load: {
              status: "failed",
              message: error instanceof Error ? error.message : String(error),
            },
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [modelId]);

  return entry.id === modelId ? entry.load : INITIAL_LOAD;
}
