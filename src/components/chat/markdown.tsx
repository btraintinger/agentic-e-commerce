"use client";

import { Streamdown, defaultRehypePlugins } from "streamdown";
import { rehypeAlignNumbers } from "./markdown-tables";

// A custom rehypePlugins array also disables the allowedTags schema merge of
// Streamdown, which only applies to its default list.
const plugins = {
  true: [
    ...Object.values(defaultRehypePlugins),
    rehypeAlignNumbers({ streaming: true }),
  ],
  false: [
    ...Object.values(defaultRehypePlugins),
    rehypeAlignNumbers({ streaming: false }),
  ],
};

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
        rehypePlugins={plugins[`${streaming}`]}
      >
        {children}
      </Streamdown>
    </div>
  );
}
