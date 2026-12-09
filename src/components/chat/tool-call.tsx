"use client";

import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { getToolName } from "ai";
import { WrenchIcon } from "lucide-react";
import { replies } from "@/agent/replies";
import type { ProductOption, ToolReply } from "@/agent/types";
import { JsonBlock } from "@/components/chat/json-block";
import { Markdown } from "@/components/chat/markdown";
import { ProductList } from "@/components/chat/product-card";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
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
  /** Called when the user adds an option from a card. */
  onAdd?: (option: ProductOption) => void;
  /** The chat is busy, so a card cannot add yet. */
  busy?: boolean;
};

/** What the shop tools return; any other tool output is shown only as JSON. */
function isToolReply(output: unknown): output is ToolReply {
  return (
    typeof output === "object" &&
    output !== null &&
    "text" in output &&
    typeof output.text === "string" &&
    "input" in output
  );
}

function Answer({ text }: { text: string }) {
  return (
    <Bubble variant="muted">
      <BubbleContent>
        <Markdown>{text}</Markdown>
      </BubbleContent>
    </Bubble>
  );
}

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

export function ToolCall({
  part,
  running,
  onAdd,
  busy = false,
}: ToolCallProps) {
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
    const reply = !failed && isToolReply(part.output) ? part.output : undefined;
    // The input after the values of the message replaced the model's.
    const input = reply ? reply.input : part.input;
    const output = reply
      ? {
          text: reply.text,
          ...(reply.options ? { options: reply.options } : {}),
        }
      : part.output;
    return (
      <>
        <Trace
          data-testid="tool-call"
          data-call={JSON.stringify({
            tool: name,
            input,
            ...(failed ? { error: part.errorText } : {}),
          })}
        >
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <ToolLine
                title={`${failed ? "Failed to run" : "Ran"} ${name}`}
                status={failed ? "error" : undefined}
              />
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent className="flex flex-col gap-2">
              <JsonBlock title="Input" value={input} />
              {failed ? (
                <JsonBlock title="Error" value={part.errorText} plain />
              ) : (
                <JsonBlock title="Output" value={output} />
              )}
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
        {failed && <Answer text={replies.retry} />}
        {reply && <Answer text={reply.text} />}
        {reply?.options && (
          <ProductList
            options={reply.options}
            disabled={busy || !onAdd}
            onAdd={(option) => onAdd?.(option)}
          />
        )}
      </>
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
