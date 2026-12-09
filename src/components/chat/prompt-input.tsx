"use client";

import { ArrowUpIcon, SquareIcon } from "lucide-react";
import {
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";

type PromptInputProps = {
  /** Blocks sending, for example while the model loads. */
  disabled: boolean;
  /** A reply is on its way, so the send button becomes a stop button. */
  streaming: boolean;
  onSubmit: (text: string) => void;
  onStop: () => void;
  /** Controls at the start of the footer, such as the model selector; they wrap on a narrow screen. */
  tools?: ReactNode;
};

export function PromptInput({
  disabled,
  streaming,
  onSubmit,
  onStop,
  tools,
}: PromptInputProps) {
  const [value, setValue] = useState("");

  function submit() {
    const text = value.trim();
    if (disabled || streaming || text === "") return;
    setValue("");
    onSubmit(text);
  }

  function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    event.preventDefault();
    submit();
  }

  return (
    <form onSubmit={onFormSubmit}>
      <InputGroup>
        <InputGroupTextarea
          data-testid="chat-input"
          aria-label="Message"
          placeholder="Write a message"
          rows={1}
          className="max-h-40 min-h-12 p-3"
          value={value}
          disabled={disabled}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <InputGroupAddon align="block-end" className="items-end">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {tools}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {streaming ? (
              <InputGroupButton
                type="button"
                variant="outline"
                size="icon-sm"
                className="rounded-full"
                aria-label="Stop"
                onClick={onStop}
              >
                <SquareIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                variant="default"
                size="icon-sm"
                className="rounded-full"
                data-testid="chat-send"
                aria-label="Send"
                disabled={disabled || value.trim() === ""}
              >
                <ArrowUpIcon />
              </InputGroupButton>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
