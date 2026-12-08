"use client";

import { BrainIcon } from "lucide-react";
import { useId } from "react";
import { InputGroupButton } from "@/components/ui/input-group";

type ThinkingToggleProps = {
  /** The user's choice; it has no effect on a model that cannot think. */
  thinking: boolean;
  /** False when the model's chat template has no thinking mode. */
  available: boolean;
  /** Blocks the switch, for example while an answer streams. */
  disabled?: boolean;
  onChange: (thinking: boolean) => void;
};

export function ThinkingToggle({
  thinking,
  available,
  disabled = false,
  onChange,
}: ThinkingToggleProps) {
  const hintId = useId();
  const pressed = thinking && available;
  return (
    <InputGroupButton
      size="sm"
      className="h-auto min-h-7 max-w-full min-w-0 shrink py-1 text-left whitespace-normal"
      variant={pressed ? "secondary" : "ghost"}
      aria-label="Thinking"
      aria-pressed={pressed}
      aria-describedby={available ? undefined : hintId}
      disabled={!available || disabled}
      focusableWhenDisabled
      onClick={() => onChange(!thinking)}
    >
      <BrainIcon />
      <span className="flex min-w-0 flex-col items-start leading-tight">
        Thinking
        {!available && (
          <span
            id={hintId}
            className="text-xs font-normal text-muted-foreground"
          >
            This model cannot think
          </span>
        )}
      </span>
    </InputGroupButton>
  );
}
