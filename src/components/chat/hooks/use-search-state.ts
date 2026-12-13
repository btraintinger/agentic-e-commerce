"use client";

import { useEffect, useRef, useState } from "react";
import { embedCatalogText } from "@/catalog/embed-text";

export type SearchState = "loading" | "ready" | "failed";

/** Loads the search model once, as soon as the chat can run. */
export function useSearchState(start: boolean): SearchState {
  const [state, setState] = useState<SearchState>("loading");
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    embedCatalogText("query", "warm up").then(
      () => setState("ready"),
      (error: unknown) => {
        console.error(error);
        setState("failed");
      },
    );
  }, [start]);
  return state;
}
