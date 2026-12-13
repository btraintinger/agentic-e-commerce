"use client";

import type { ModelLoad } from "@/components/chat/hooks/use-model-load";
import type { SearchState } from "@/components/chat/hooks/use-search-state";

export function Notice({ load, label }: { load: ModelLoad; label: string }) {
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

export function SearchNotice({ state }: { state: SearchState }) {
  if (state === "ready") return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {state === "loading"
        ? "Loading the search model…"
        : "The search model could not be loaded. Only exact words are found."}
    </p>
  );
}
