"use client";

import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { getToolName } from "ai";
import { WrenchIcon } from "lucide-react";
import { HELLO_WORLD_TOOL, helloWorldOutput } from "@/agent/tools";
import { HelloWorldCard } from "@/components/chat/hello-world-card";
import { JsonBlock } from "@/components/chat/json-block";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

export type ToolPart = ToolUIPart | DynamicToolUIPart;

type ToolCallProps = {
  part: ToolPart;
  /** The turn is still running, so a call without a result is in progress. */
  running: boolean;
};

function ToolLine({
  title,
  status,
}: {
  title: string;
  status?: "running" | "error" | "pending";
}) {
  return (
    <TraceLine status={status}>
      <TraceIcon>
        <WrenchIcon />
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
    </TraceLine>
  );
}

export function ToolCall({ part, running }: ToolCallProps) {
  const name = getToolName(part);

  if (
    part.state === "output-denied" ||
    (part.state === "approval-responded" && !part.approval.approved)
  ) {
    return (
      <Trace>
        <ToolLine title={`Denied ${name}`} />
      </Trace>
    );
  }

  if (part.state === "approval-requested") {
    return (
      <Trace>
        <ToolLine
          title={`Waiting for approval to run ${name}`}
          status="pending"
        />
      </Trace>
    );
  }

  if (part.state === "output-available" || part.state === "output-error") {
    const failed = part.state === "output-error";
    const card =
      !failed && name === HELLO_WORLD_TOOL
        ? helloWorldOutput.safeParse(part.output)
        : undefined;
    return (
      <Trace>
        <TraceCollapsible>
          <TraceCollapsibleTrigger>
            <ToolLine
              title={`${failed ? "Failed to run" : "Ran"} ${name}`}
              status={failed ? "error" : undefined}
            />
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="flex flex-col gap-2">
            <JsonBlock title="Input" value={part.input} />
            {failed ? (
              <JsonBlock title="Error" value={part.errorText} plain />
            ) : (
              <JsonBlock title="Output" value={part.output} />
            )}
          </TraceCollapsibleContent>
        </TraceCollapsible>
        {card?.success && <HelloWorldCard {...card.data} />}
      </Trace>
    );
  }

  return (
    <Trace>
      <ToolLine
        title={`${running ? "Running" : "Failed to run"} ${name}`}
        status={running ? "running" : "error"}
      />
    </Trace>
  );
}
