"use client";

import { CircleCheckIcon, LoaderCircleIcon } from "lucide-react";
import { useState } from "react";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

type ReasoningProps = {
  text: string;
  /** The model is still thinking. The text opens while it streams and closes after. */
  running: boolean;
};

export function Reasoning({ text, running }: ReasoningProps) {
  // Undefined until the reader opens or closes the text; then that choice wins.
  const [open, setOpen] = useState<boolean | undefined>(undefined);
  const content = text.trim();

  const line = (
    <TraceLine status={running ? "running" : undefined}>
      <TraceIcon>
        {running ? (
          <LoaderCircleIcon className="animate-spin" />
        ) : (
          <CircleCheckIcon />
        )}
      </TraceIcon>
      <TraceTitle>{running ? "Thinking" : "Thought"}</TraceTitle>
    </TraceLine>
  );

  return (
    <Trace>
      {content === "" ? (
        line
      ) : (
        <TraceCollapsible
          open={open ?? running}
          onOpenChange={(next) => setOpen(next)}
        >
          <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="whitespace-pre-wrap">
            {content}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      )}
    </Trace>
  );
}
