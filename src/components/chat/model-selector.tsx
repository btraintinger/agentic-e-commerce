"use client";

import { ChevronDownIcon } from "lucide-react";
import {
  ENGINE_LABELS,
  findModel,
  findSize,
  modelSizes,
  FAMILIES,
  type ModelOption,
  type ModelSize,
} from "@/agent/models/catalog";
import {
  isSupported,
  pickBuild,
  sizeUnsupportedReason,
  unsupportedReason,
  type Support,
} from "@/agent/models/support";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroupButton } from "@/components/ui/input-group";

type ModelSelectorProps = {
  /** Id of the model the chat runs on; none while the browser is still being checked. */
  modelId?: string;
  /** What this browser can run; the lists stay disabled until it is known. */
  support?: Support;
  /** Shown instead of the model name when the model is not in the list. */
  label?: string;
  onModelChange?: (id: string) => void;
  disabled?: boolean;
};

function describe(model: ModelOption) {
  const parts = [model.size];
  if (model.note) parts.push(model.note);
  return parts.join(" · ");
}

function megabytes(size: string) {
  const [amount = "0", unit] = size.split(" ");
  return Number(amount) * (unit === "GB" ? 1000 : 1);
}

/** The smallest to the largest download of the builds, such as `1.2–2.7 GB`. */
function downloadRange({ builds }: ModelSize) {
  const sorted = [...builds].sort(
    (a, b) => megabytes(a.size) - megabytes(b.size),
  );
  const first = sorted[0]?.size ?? "";
  const last = sorted.at(-1)?.size ?? "";
  if (first === last) return first;
  const [amount, unit] = first.split(" ");
  return unit === last.split(" ")[1] ? `${amount}–${last}` : `${first}–${last}`;
}

const SIZES = modelSizes();

export function ModelSelector({
  modelId,
  support,
  label,
  onModelChange,
  disabled,
}: ModelSelectorProps) {
  const current = modelId ? findModel(modelId) : undefined;
  const currentSize = modelId ? findSize(modelId) : undefined;
  const selectable = onModelChange !== undefined && support !== undefined;
  const title = label ?? current?.label ?? modelId ?? "Model";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <InputGroupButton
              size="sm"
              aria-label="Model"
              disabled={disabled || !selectable}
            />
          }
        >
          {title}
          <ChevronDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-96 min-w-56">
          <DropdownMenuRadioGroup
            value={currentSize?.key ?? ""}
            onValueChange={(value: unknown) => {
              const size = SIZES.find((candidate) => candidate.key === value);
              if (size && current && support)
                onModelChange?.(pickBuild(size, current.engine, support).id);
            }}
          >
            {FAMILIES.map((family, index) => (
              <DropdownMenuGroup key={family}>
                {index > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel>{family}</DropdownMenuLabel>
                {SIZES.filter((size) => size.family === family).map((size) => {
                  const reason =
                    support && sizeUnsupportedReason(size, support);
                  return (
                    <DropdownMenuRadioItem
                      key={size.key}
                      value={size.key}
                      disabled={!support || reason !== undefined}
                      closeOnClick
                    >
                      <div className="flex flex-col">
                        <div>{`${size.params}B`}</div>
                        <div className="text-xs text-muted-foreground">
                          {reason ?? downloadRange(size)}
                        </div>
                      </div>
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <InputGroupButton
              size="sm"
              aria-label="Engine"
              disabled={disabled || !selectable || !currentSize}
            />
          }
        >
          {current ? ENGINE_LABELS[current.engine] : "Engine"}
          <ChevronDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <DropdownMenuRadioGroup
            value={modelId ?? ""}
            onValueChange={(value: unknown) => {
              if (typeof value === "string") onModelChange?.(value);
            }}
          >
            {currentSize?.builds.map((build) => (
              <DropdownMenuRadioItem
                key={build.id}
                value={build.id}
                disabled={!support || !isSupported(build, support)}
                closeOnClick
              >
                <div className="flex flex-col">
                  <div>{ENGINE_LABELS[build.engine]}</div>
                  <div className="text-xs text-muted-foreground">
                    {(support && unsupportedReason(build, support)) ??
                      describe(build)}
                  </div>
                </div>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
