# Shopping agent

The chat runs a small language model in the browser and lets it call shop tools
with the AI SDK. Which model and engine (WebLLM, wllama, Transformers.js) runs
is the user's choice; see the [chat page](chat.md). A model this small picks
the wrong tool or invents values often, so the code around it narrows its
choice before the call and checks its arguments after the call. The pipeline
below does not depend on the engine.

## One message

| Step    | What happens                                                                                       | Where                           |
| ------- | -------------------------------------------------------------------------------------------------- | ------------------------------- |
| Route   | Clear words pick one tool; otherwise the closest intent examples do. Off-topic messages get none.  | `router.ts`, `corrections.ts`   |
| Prompt  | The rules and examples of these tools, the shown options or the cart, and only the latest message. | `agent.ts`                      |
| Model   | One step: the model calls one of the allowed tools.                                                | `agent.ts` (`ToolLoopAgent`)    |
| Correct | Values the message states (prices, sizes, numbers, quantities, products) replace the model's.      | `corrections.ts`                |
| Run     | The tool searches the catalog through tRPC or changes the cart.                                    | `tools.ts`, `product-search.ts` |
| Reply   | The tool's fixed text is the answer. There is no second model call.                                | `replies.ts`                    |

Fixed replies keep answers fast and grounded: the model never describes
products it has not seen.

## Examples

The prompt holds a few examples of each allowed tool as earlier turns: the user
message, then the assistant's call as a `tool_call` code fence, the format
`@browser-ai/web-llm` asks the model to write. The other engines get the same
text.

## Thinking

The agent asks WebLLM not to think. The thinking switch of the chat, applied by
the model setup in `models/session.ts`, overrides this option on every request.
The think block is split off into reasoning parts and shown in the chat.

## Files

| File                  | What lives there                                                     |
| --------------------- | -------------------------------------------------------------------- |
| `agent.ts`            | Prompt, examples, and the agent with its session                     |
| `types.ts`            | Shared types: options, cart lines and controls, tool replies         |
| `router.ts`           | Intent examples and the embedding-based choice of tools              |
| `corrections.ts`      | Rules that read the message and replace the model's choice or values |
| `tools.ts`            | The tool schemas and what each tool does                             |
| `product-search.ts`   | Catalog search, semantic when the embedding model is loaded          |
| `product-options.ts`  | Numbered options: the cheapest fitting offer of each product         |
| `search-reference.ts` | Earlier searches of the chat and lookup by product name              |
| `replies.ts`          | Every text the code says to the user                                 |

## Corrections

The rules trust only what the message says unambiguously. Examples:

- A price counts only if the message states it; "between 80 and 20" is a range.
- A size counts only as a word of the message; letter sizes in upper case.
- A gender counts only if the model quotes words of the message that state it.
- An option number of the model counts only if the message contains a number
  that is not the quantity: "Add two hoodies" and "add 2" pick no option 2 but
  ask which option is meant, while "add 1" without a product name picks
  option 1. "add it" picks a single shown option.
- A question such as "do you have …" is a search, not a purchase.

When a value is unclear, the tool asks instead of guessing.

## Switches

Two constants turn parts off to compare the model with and without help:

- `useRouter` in `agent.ts`: `false` gives the model every tool.
- `useCorrections` in `corrections.ts`: `false` passes the model's choice and
  arguments through and drops `genderWords` from the search schema.

## Tests

`test/unit/agent/` runs the agent with a scripted model and tests the rules
directly. `test/e2e/` replays chats with the real model in Chrome
(`pnpm test:prompts`); see the [test plan](testing.md). The e2e driver reads
each call from the `data-call` attribute of the `tool-call` element.
