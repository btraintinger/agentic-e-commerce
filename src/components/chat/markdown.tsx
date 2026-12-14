"use client";

import { Streamdown } from "streamdown";

type MarkdownProps = {
  children: string;
  /** The text is still streaming in. */
  streaming?: boolean;
};

export function Markdown({ children, streaming = false }: MarkdownProps) {
  return (
    <div className="typeset typeset-chat">
      <Streamdown
        controls={false}
        isAnimating={streaming}
        tableMaxHeight="none"
      >
        {children}
      </Streamdown>
    </div>
  );
}
