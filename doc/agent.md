# Shopping agent

The chat runs a small language model in the browser (`Qwen3-0.6B` through
WebLLM) and lets it call shop tools with the AI SDK. A model this small picks
the wrong tool or invents values often, so the code around it narrows its
choice before the call and checks its arguments after the call.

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

## Files

| File                  | What lives there                                                     |
| --------------------- | -------------------------------------------------------------------- |
| `agent.ts`            | Prompt, examples, and the agent with its session                     |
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
(`pnpm test:prompts`); see the [test plan](testing.md).
