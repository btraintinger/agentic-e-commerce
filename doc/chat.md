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

The agent is the shop agent of the [agent page](agent.md): router, corrections,
and the tools `searchProducts`, `addToCart`, `removeFromCart`,
`setCartQuantity`, and `clearCart`. One agent exists per loaded model, and the
chat gives it the tRPC client, the query client, and the cart controls of
`CartProvider`, which read the latest cart through a ref. Its examples are written
as `tool_call` code fences, the format of `@browser-ai/web-llm` (see the
[agent page](agent.md#examples)).

A failed reply shows `replies.failure`, and the error goes to the console.

The home page loads the router's search model (`loadIntents`) once, as soon as
the browser check lets the chat start. Until it loads, the chat shows a quiet
notice; if it fails, the notice says that only exact words are found, and
searches fall back to text.

## Conversation and cart

The tool reply is the answer: `ToolReply.text` shows in a message bubble, above
a collapsible trace with the call's input and output as JSON. A search reply
with `options` adds a list of product cards (number, name, variant, price, and
an Add button). The button puts the option into the cart and appends the
returned text as an assistant message; it is disabled while the chat is busy.
The cart is a button with an item count in the page header, next to the theme
toggle. It opens a side sheet with numbered lines (name, variant, unit price,
quantity stepper, remove button), the subtotal, and a "Check total" button that
calls `cart.validate` and shows shipping, the grand total, and issues.
"New chat" forgets the shown options and searches, and keeps the cart.

The end-to-end driver relies on these hooks: `data-testid` `chat` (with
`data-model-ready`, `data-busy`, and `data-search-state`), `chat-input`,
`chat-send`, `chat-entry` (with `data-role`), `chat-new`, `tool-call` (with the
call as JSON in `data-call`), `product-card`, `cart-open`, `cart-count`, and
`cart-line`.

[Model switching](../src/agent/models/session.ts) · [Engines](../src/agent/models/engines/) · [Agent](agent.md) ·
[Chat UI](../src/components/chat/chat.tsx) · [Cart](../src/components/cart/cart-sheet.tsx)
