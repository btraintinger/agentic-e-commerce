"use client";

import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { getToolName } from "ai";
import { WrenchIcon } from "lucide-react";
import { isProductView, isShopError, type ProductView } from "@/agent/views";
import { JsonBlock } from "@/components/chat/json-block";
import { ProductList } from "@/components/product/product-card";
import { ProductCompare } from "@/components/product/product-compare";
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

/** The valid products of a search or comparison result; any other output has none. */
function foundProducts(name: string, output: unknown): ProductView[] {
  if (
    (name !== "searchProducts" && name !== "compareProducts") ||
    typeof output !== "object" ||
    output === null ||
    !("products" in output) ||
    !Array.isArray(output.products)
  )
    return [];
  return output.products.filter(isProductView);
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
    // A tool reports a wrong request as { error }, so the model can retry.
    const error = failed
      ? part.errorText
      : isShopError(part.output)
        ? part.output.error
        : undefined;
    const products = failed ? [] : foundProducts(name, part.output);
    return (
      <>
        <Trace
          data-testid="tool-call"
          data-call={JSON.stringify({
            tool: name,
            input: part.input,
            ...(error === undefined ? {} : { error }),
          })}
        >
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <ToolLine
                title={`${failed ? "Failed to run" : "Ran"} ${name}`}
                status={error === undefined ? undefined : "error"}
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
        </Trace>
        {name === "compareProducts"
          ? products.length >= 2 && <ProductCompare products={products} />
          : products.length > 0 && <ProductList products={products} />}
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
