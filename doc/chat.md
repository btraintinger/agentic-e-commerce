# Chat

The home page runs a model in the browser. The prompt footer has two
dropdowns for it, filled from the [model catalog](../src/agent/models/catalog.ts).
The model menu lists the families (Qwen3.5, Bonsai (1-bit), MiniCPM5,
LFM3) with their sizes, smallest first, and shows the download range
over the builds of each size. The engine menu lists the builds of the chosen
size: WebLLM (WebGPU only), wllama (llama.cpp on the CPU), and Transformers.js,
each with its download size and note. Every catalog entry is one build, with
a stable `id`, a `family`, a size in billions of `params`, and the label
`<family> <params>B`. The saved choice is that build `id`. A size is greyed out
only when none of its builds runs in this browser, and an engine only when that
build does not, each with the reason. Picking a size keeps the current engine
when the size has a build for it that runs here, and otherwise takes the first
build that runs in the order WebLLM, wllama, Transformers.js
(`pickBuild` in [`support.ts`](../src/agent/models/support.ts)).

Each build says what it needs: `needsGpu` is `webgpu-f16` for models that
compute in 16-bit floats (the `q4f16` MLC builds and the `q4f16` ONNX build),
`webgpu` for the Qwen3.5 4B ONNX build, and is left out for models that also
run on the CPU (WebLLM models always set it). Transformers.js runs on
`device: "webgpu"` whenever the probe found a WebGPU adapter, and on `"wasm"`
otherwise; a model with `needsGpu` never uses WebAssembly. A GPU that exists
but fails to initialise is not retried on the CPU. The 1-bit Bonsai
ONNX models (1.7B, 4B, 8B) can run without WebGPU, but only the builds under
1 GB (1.7B and 4B) carry the "Runs without WebGPU" note, as for Qwen3.5; the 8B
(1.3 GB) has none. That rests on their graphs and the
runtime binary, not on a browser test: the graphs compute in 32-bit floats,
their matrix products are 2-bit `MatMulNBits` operators (a lookup expands the
1-bit weights to 2 bits), and the WebAssembly runtime of the installed
`onnxruntime-web` contains CPU kernels for those operators. The Qwen3.5 ONNX
models use the `q4` build for the same reason: its graph computes in 32-bit
floats from standard operators plus `MatMulNBits`, `GroupQueryAttention`,
`RotaryEmbedding`, and `SkipSimplifiedLayerNormalization`, all in that
WebAssembly runtime, whereas the `q4f16` build would need `shader-f16`. They
load as `qwen3_5` text models (`embed_tokens` and `decoder_model_merged` only,
no vision encoder), and the sizes are those two files plus their external
data. The 2B and 0.8B builds can run on WebAssembly without a GPU, but only the
0.8B carries the "Runs without WebGPU" note, because the 2B is slow there; the
4B build needs WebGPU, because its 2.9 GiB of weights may exhaust the memory of
WebAssembly. None of this is tested in a browser. The download sizes are the sizes of the files a build fetches, as
listed by the Hugging Face API. On load the page probes the browser once
([`support.ts`](../src/agent/models/support.ts)): a WebGPU adapter must resolve
(`navigator.gpu` alone is not enough), the adapter must offer `shader-f16` for
`webgpu-f16` models, and WebAssembly must run for the CPU engines. Until the
probe finishes the chat shows "Checking this browser…", loads nothing, and
keeps the input and both dropdowns disabled. The default is the 1-bit
`Bonsai 1.7B` on wllama, which runs on WebAssembly without WebGPU. The choice is saved
in `localStorage`; the chat starts loading that model once the probe is done,
and the weights are cached by the browser. The input stays disabled until the
model has loaded. Only one model stays in memory: switching ends the old
model's worker or unloads it first, and the conversation carries over to the
new model. The dropdowns are disabled while an answer streams. On a narrow
screen the footer controls wrap onto a second line.

Ternary-Bonsai 2 (2B, 4B, 9B, `Q2_0` GGUF, derived from Qwen3.5) is not
offered for now. Its model cards need llama.cpp release b11556 (2026-10-11) or
newer, which added the activation runtime these weights need; older builds give
wrong output without a warning. wllama 3.6.1 bundles llama.cpp commit 83d855c
(2026-08-27), and in a browser check it loaded the 2B `Q2_0` file but generated
gibberish (also with flash attention off and an f32 KV cache), whereas 1-bit
Bonsai 1.7B and Qwen3.5 0.8B answered correctly in the same page. wllama 4.0.0
(llama.cpp 0b51bb2) is newer than b11556 and, per its release notes, loads a GGUF
of any size as is, which would also cover the 2557 MB 9B file that wllama 3.6.1
cannot load (2 GB file limit). The app stays on 3.6.1 because `@browser-ai/wllama`
3.0.0 pins `@wllama/wllama` to exactly that version; an override was not tested.
The old Ternary-Bonsai ONNX build is removed.

MiniCPM5 1B is offered on wllama only (`MiniCPM5-1B-Q4_K_M.gguf`, 688 MB, with
the "Runs without WebGPU" note because it is under 1 GB). It handles
`enable_thinking` like the 2B (true opens `<think>`, false adds an empty
block), so it can think. It has not been loaded in a browser. There is no ONNX
build of it: `onnx-community/MiniCPM5-1B` is an onnxruntime-genai export (a
`model.onnx` of 566 KB plus a 2.2 GB `model.onnx.data` at the repository root,
`genai_config.json`, no `config.json`, no `onnx/` folder), which Transformers.js 4.3.2 cannot load. For
the 2B there is no ONNX build from onnx-community or openbmb, only unofficial
uploads, so the 2B stays on WebLLM and wllama.

wllama loads its WebAssembly from jsDelivr, so `@wllama/wllama` is pinned to
the exact version of `@browser-ai/wllama` expects. The wllama context is 8192
tokens. `Qwen3.5-4B` on wllama comes from a third-party pre-split copy, because
wllama allows 2 GB per file. `LFM3-1.7B` (ONNX only, until wllama 4.x) is under the
[LFM Open License](https://huggingface.co/LiquidAI/LFM3-1.7B), which is free
for companies under $10M in revenue; the browser downloads the weights from
Hugging Face, and the app ships none.

Thinking is a switch in the prompt footer, off by default because the small
models reason poorly and the wllama context is 8192 tokens. The choice is saved
in `localStorage` (`chat-thinking`) and applies to the next message without
reloading the model: a middleware in
[`session.ts`](../src/agent/models/session.ts) adds the engine's option to every
request (`enable_thinking` in `extra_body` for WebLLM, `enableThinking` for
wllama and Transformers.js). WebLLM acts only on `false`, which starts the
reply with an empty think block; with `true` it adds nothing, so the model
decides by itself, and the Qwen3.5 and MiniCPM5 MLC builds may then answer
without thinking. wllama and Transformers.js pass `enable_thinking` to the
chat template. The catalog marks each model with `thinking`, read from its chat
template on Hugging Face: Qwen3.5 (the 0.8B and 2B templates think only when
asked, the 4B template unless told not to), MiniCPM5, and LFM3 can think; the
1-bit Bonsai templates (GGUF and ONNX, all sizes) always end the prompt with an
empty think block, so the switch is disabled for them, with the reason shown next to it.
The switch is also locked while an answer streams. A `<think>` block that
streams is split into reasoning parts, which the chat shows in a collapsible
line. With thinking on, the wllama and Transformers.js prompts already end
with `<think>`, so the output starts inside the block and only `</think>`
streams; the middleware reads such a request with `startWithReasoning`, chosen
per request so the model object stays the same. WebLLM adds no prefix, so its
model writes its own `<think>` and is read as usual, as is every request with
thinking off. A model that writes a second `<think>` after the prompt's one, or
never closes the block, is not handled: its text shows as reasoning.

## Agent and tools

The agent is the shop agent of the [agent page](agent.md): a short system
prompt (enriched before each turn with live cart context by `prepareCall`), the
whole chat as history, and the seven tools `listCategories`, `searchProducts`,
`compareProducts`, `addToCart`, `removeFromCart`, `clearCart`, and `viewCart`. One agent exists per
loaded model; the shop (product numbers and actions) outlives it, so a model
switch keeps the numbers. The shop gets the tRPC client, the query client, the
cart controls, and the shared product number registry from `CartProvider`.

A failed reply shows "Something went wrong", and the error goes to the console.

The home page preloads the embedding model of the search once, as soon as the
browser check lets the chat start. Until it loads, the chat shows a quiet
notice; if it fails, the notice says that only exact words are found, and
searches fall back to text.

## Tables

Markdown tables in answers render with the native table of Streamdown,
restyled for the bubble in `globals.css`: transparent, one bordered frame,
a tinted header, compact rows with dividers. Wide tables scroll sideways
inside the bubble and long ones show in full. A shadow at the edge of the
frame shows on the side with more content, in the colour of the bubble. On
phones the assistant bubble with a table uses the full width, so it widens
once when the table appears.

A column whose body cells are all numbers or prices (`€94.90`, `1,299 €`,
`-5%`) is right-aligned: the rehype plugin in `markdown-tables.ts` marks its
cells `data-numeric`. A sign comes before the currency, so `€-5` does not
count. Explicit `:---:` or `---:` alignment is kept. While an answer streams,
the last row of every table in it is ignored, since its cells may still be half
typed. A finished table above the streaming text can therefore change its
alignment once, when streaming ends. Streamdown shows the header line as plain
text until the delimiter row arrives; that brief moment is accepted.

## Conversation and cart

The model writes the answer. Each tool call is a foldable line with the call's
input and output as JSON; a call that returns `{ error }` shows as failed. A
search adds a product card for each product, in full: number, name, brand,
description, every variant, and every offer (in-stock offers first, cheapest
first, followed by out-of-stock offers) with price, shipping, delivery days,
stock, vendor, and its own Add button. Out-of-stock offers display an "Out of
stock" badge with a disabled Add button, and variants or products with no
in-stock offers show "Out of stock" in place of a price. Card Add buttons call
`shop.addOffer(offerId)` synchronously (disabled while a reply streams or when
out of stock) and cart sheet controls (more, fewer, remove, clear cart) mutate
the cart store directly without injecting synthetic tool calls into the chat;
the model sees the live cart on the next turn via `prepareCall`.
`compareProducts` adds one comparison card instead (`ProductCompare`, same
`Card` as the product cards): a table with one column per product (number,
name, brand) and rows for the price of the cheapest in-stock offer with its
vendor ("from Acme Outdoor", "Best price"), the delivery and shipping of that
same offer ("Fastest"), stock, the number of variants, and every attribute that
differs; what all products share is said once below ("Same for all: …"). The
badges only appear with a single winner among at least two products with a
value; a muted line says that price, shipping, and delivery are those of each
product's cheapest offer. The card scrolls sideways, with the row labels sticking to the left, so
four products fit a phone. It has no Add buttons and shows nothing when the
call returns `{ error }` or fewer than two valid products.
The cart is a button with an item count in the page header, next to the theme
toggle. The count is the sum of the quantities in the local store. The sheet
shows the cart as `cart.validate` quotes it: `useCartQuote`
(`use-cart-quote.ts`) uses `cartQuoteOptions` (`src/cart/quote.ts`), a TanStack
query keyed on the cart items that calls `cart.validate` with
`{ offerId, quantity }` of every item, keeps the previous quote while a new one
loads (`keepPreviousData`), and does not run for an empty cart. The sheet
renders the response directly, one group per shipment under `vendorName` (with
" · Warehouse n" when one vendor ships from several warehouses). A group shows
the hint "Add €X more for free shipping" or "Free shipping" from
`freeShippingMissing`, one row per item (reactive `#n` product badge from
`CartProvider` when assigned, name, variant, unit price, line total, quantity
stepper, remove button), and the shipping (when not free), package tax, and
delivery days of the shipment. Below the groups are the totals (items, shipping
with package tax, total) and the delivery estimate with the package count.

The plus button stops at the `maxQuantity` of the item and the row then says
"Max N". While a new quote loads, the old one stays visible and the steppers and
remove buttons wait, because their limits may be out of date. Issues that name
an offer (out of stock, unknown offer, invalid quantity) are shown as readable
rows (product name, variant, and reason when known; server message otherwise)
with a button that drops the item from the cart. The header shows a "Clear cart"
button when non-empty. The first load shows a loading line and a failed request
shows an error alert with a Retry button; there is no button to check the total
and no call limit, since the sheet always shows the current quote.

"New chat" resets the product numbers and keeps the cart. A reload keeps it
too: the browser stores only the offer ids and quantities (see the [agent
page](agent.md#cart)), and the sheet quotes them again when it opens.

The end-to-end driver relies on these hooks: `data-testid` `chat` (with
`data-model-ready`, `data-busy`, and `data-search-state`), `chat-input`,
`chat-send`, `chat-entry` (with `data-role`), `chat-new`, `tool-call` (with the
call as JSON in `data-call`), `product-card`, `product-compare`, `cart-open`, `cart-count`,
`cart-clear`, `cart-group`, `cart-line`, and `shipping-nudge`.

[Model switching](../src/agent/models/session.ts) · [Engines](../src/agent/models/engines/) · [Agent](agent.md) ·
[Chat UI](../src/components/chat/chat.tsx) · [Cart](../src/components/cart/cart-sheet.tsx)
