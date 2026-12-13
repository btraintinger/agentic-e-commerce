"use client";

import { ChevronDownIcon } from "lucide-react";
import {
  downloadRange,
  ENGINE_LABELS,
  FAMILIES,
  findModel,
  findSize,
  modelSizes,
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

const SIZES = modelSizes();

function ModelMenu({
  title,
  current,
  currentSize,
  support,
  disabled,
  onModelChange,
}: {
  title: string;
  current?: ModelOption;
  currentSize?: ModelSize;
  support?: Support;
  disabled: boolean;
  onModelChange?: (id: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <InputGroupButton size="sm" aria-label="Model" disabled={disabled} />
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
                const reason = support && sizeUnsupportedReason(size, support);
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
  );
}

function EngineMenu({
  modelId,
  current,
  currentSize,
  support,
  disabled,
  onModelChange,
}: {
  modelId?: string;
  current?: ModelOption;
  currentSize?: ModelSize;
  support?: Support;
  disabled: boolean;
  onModelChange?: (id: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <InputGroupButton size="sm" aria-label="Engine" disabled={disabled} />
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
  );
}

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
      <ModelMenu
        title={title}
        current={current}
        currentSize={currentSize}
        support={support}
        disabled={Boolean(disabled) || !selectable}
        onModelChange={onModelChange}
      />
      <EngineMenu
        modelId={modelId}
        current={current}
        currentSize={currentSize}
        support={support}
        disabled={Boolean(disabled) || !selectable || !currentSize}
        onModelChange={onModelChange}
      />
    </>
  );
}
