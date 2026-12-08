"use client";

import { Button } from "@/components/ui/button";

export const SUGGESTIONS = [
  "What do you sell?",
  "Suggest a gift for a new student",
  "What is the cheapest item you have?",
  "Help me find a good backpack",
];

type SuggestionsProps = {
  disabled?: boolean;
  onSelect: (suggestion: string) => void;
};

export function Suggestions({ disabled = false, onSelect }: SuggestionsProps) {
  return (
    <div
      role="group"
      aria-label="Suggestions"
      className="-my-1 flex shrink-0 scroll-fade-x scrollbar-none gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain py-1"
    >
      {SUGGESTIONS.map((suggestion) => (
        <Button
          key={suggestion}
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={disabled}
          onClick={() => onSelect(suggestion)}
        >
          {suggestion}
        </Button>
      ))}
    </div>
  );
}
