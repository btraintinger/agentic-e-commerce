// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LanguageModel } from "ai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Support } from "@/agent/models/support";
import { Chat } from "@/components/chat/chat";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";

type Open = {
  id: string;
  report: (progress: number, text: string) => void;
  finish: (custom?: LanguageModel) => void;
  fail: (error: Error) => void;
};

const model = vi.hoisted(() => ({
  opens: [] as unknown[],
  support: undefined as Support | undefined,
  thinking: false,
}));
const opens = () => model.opens as Open[];

// The search model: tests settle its load by hand.
const intents = vi.hoisted(() => ({
  loads: [] as { resolve: () => void; reject: (error: Error) => void }[],
}));

vi.mock("@/catalog/embed-text", () => ({
  embedCatalogText: () =>
    new Promise<number[]>((resolve, reject) => {
      intents.loads.push({ resolve: () => resolve([]), reject });
    }),
}));
vi.mock("@/trpc/client", () => ({ useTRPC: () => ({}) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/components/cart/cart-provider", async () => {
  const { createNumbers } = await import("@/catalog/numbers");
  const controls = {
    items: () => [],
    add: () => {},
    remove: () => {},
    setQuantity: () => {},
    clear: () => {},
  };
  const numbers = createNumbers();
  return {
    useCartControls: () => controls,
    useProductNumbers: () => numbers,
  };
});

const FULL: Support = {
  webgpu: true,
  shaderF16: true,
  wasm: true,
};

vi.mock("@/components/chat/hooks/use-support", () => ({
  useSupport: () => model.support,
}));

vi.mock("@/agent/models/session", () => ({
  openModel: (id: string, report: Open["report"]) =>
    new Promise((resolve, reject) => {
      model.opens.push({
        id,
        report,
        finish: (custom?: LanguageModel) => resolve(custom ?? scriptedModel()),
        fail: reject,
      });
    }),
  setThinking: (on: boolean) => {
    model.thinking = on;
  },
}));

const usage = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

// Answers "Hi", and reasons first when the thinking switch was on at the call.
function scriptedModel() {
  return new MockLanguageModelV4({
    doStream: () =>
      Promise.resolve({
        stream: convertArrayToReadableStream([
          { type: "stream-start" as const, warnings: [] },
          ...(model.thinking
            ? [
                { type: "reasoning-start" as const, id: "r-1" },
                {
                  type: "reasoning-delta" as const,
                  id: "r-1",
                  delta: "secret deliberation",
                },
                { type: "reasoning-end" as const, id: "r-1" },
              ]
            : []),
          { type: "text-start" as const, id: "t-1" },
          { type: "text-delta" as const, id: "t-1", delta: "Hi" },
          { type: "text-end" as const, id: "t-1" },
          {
            type: "finish" as const,
            finishReason: { unified: "stop" as const, raw: "stop" },
            usage,
          },
        ]),
      }),
  });
}

beforeEach(() => {
  intents.loads = [];
  model.opens = [];
  model.thinking = false;
  model.support = FULL;
  localStorage.clear();
});
afterEach(cleanup);

const NO_GPU: Support = { ...FULL, webgpu: false, shaderF16: false };

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  name: "Model" | "Engine",
) {
  await user.click(screen.getByRole("button", { name }));
  return within(await screen.findByRole("menu"));
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  menu: "Model" | "Engine",
  item: RegExp | string,
) {
  const items = await openMenu(user, menu);
  await user.click(items.getByRole("menuitemradio", { name: item }));
}

async function finish(open: Open, custom?: LanguageModel) {
  await act(() => {
    open.finish(custom);
    return Promise.resolve();
  });
}

test("keeps the input disabled and shows download progress until the model is ready", async () => {
  render(<Chat />);
  const input = screen.getByRole("textbox", { name: "Message" });

  expect(opens()[0]?.id).toBe("bonsai-1.7b-gguf");
  expect(input).toBeDisabled();
  expect(screen.getByRole("button", { name: "Model" })).toHaveTextContent(
    "Bonsai (1-bit) 1.7B",
  );
  expect(screen.getByRole("button", { name: "Engine" })).toHaveTextContent(
    "wllama",
  );
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "What do you sell?" }),
  ).toBeDisabled();
  act(() => opens()[0]?.report(0.4, "Loading model from cache"));
  expect(
    screen.getByRole("progressbar", { name: "Model download" }),
  ).toHaveAttribute("aria-valuenow", "40");

  await finish(opens()[0]);
  expect(input).toBeEnabled();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});

test("starts on the default model, which needs no WebGPU, when the browser has none", () => {
  model.support = NO_GPU;

  render(<Chat />);

  expect(opens()[0]?.id).toBe("bonsai-1.7b-gguf");
  expect(screen.getByRole("button", { name: "Engine" })).toHaveTextContent(
    "wllama",
  );
});

test("starts on the default model when the GPU lacks shader-f16", () => {
  model.support = { ...FULL, shaderF16: false };

  render(<Chat />);

  expect(opens()[0]?.id).toBe("bonsai-1.7b-gguf");
});

test("loads nothing and keeps the input and both selectors disabled until the browser check finishes", async () => {
  const user = userEvent.setup();
  model.support = undefined;
  const { rerender } = render(<Chat />);

  expect(opens()).toHaveLength(0);
  expect(screen.getByRole("status")).toHaveTextContent("Checking this browser");
  expect(screen.getByRole("textbox", { name: "Message" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Model" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Engine" })).toBeDisabled();
  expect(
    screen.queryByRole("progressbar", { name: "Model download" }),
  ).not.toBeInTheDocument();

  model.support = NO_GPU;
  rerender(<Chat />);

  expect(opens().map((open) => open.id)).toEqual(["bonsai-1.7b-gguf"]);
  expect(screen.queryByText(/Checking this browser/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Model" })).toHaveTextContent(
    "Bonsai (1-bit) 1.7B",
  );
  const menu = await openMenu(user, "Model");
  expect(menu.getAllByRole("menuitemradio")).toHaveLength(9);
});

test("lists the families in order, each with its sizes from smallest to largest", async () => {
  const user = userEvent.setup();
  render(<Chat />);

  const menu = await openMenu(user, "Model");

  const families = ["Qwen3.5", "Bonsai (1-bit)", "MiniCPM5", "LFM3"];
  const sizes = families.map((family) =>
    within(menu.getByRole("group", { name: family }))
      .getAllByRole("menuitemradio")
      .map((item) => item.textContent?.match(/^[\d.]+B/)?.[0]),
  );
  expect(sizes).toEqual([
    ["0.8B", "2B", "4B"],
    ["1.7B", "4B", "8B"],
    ["1B", "2B"],
    ["1.7B"],
  ]);
  const headings = menu
    .getAllByRole("group")
    .map((group) => group.getAttribute("aria-labelledby"))
    .filter(Boolean)
    .map((id) => document.getElementById(id ?? "")?.textContent);
  expect(headings).toEqual(families);
  expect(menu.queryByText("WebLLM")).not.toBeInTheDocument();
  expect(
    menu.getByRole("menuitemradio", { name: /^4B 2.4–3.1 GB/ }),
  ).toBeInTheDocument();
  expect(
    menu.getByRole("menuitemradio", { name: /^0.8B 450–650 MB/ }),
  ).toBeInTheDocument();
  expect(
    menu.getByRole("menuitemradio", { name: /^2B 1.4–1.6 GB/ }),
  ).toBeInTheDocument();
  expect(
    menu.getByRole("menuitemradio", { name: /^8B 1.2–1.3 GB/ }),
  ).toBeInTheDocument();
  expect(
    menu.getByRole("menuitemradio", { name: /^4B 570–660 MB/ }),
  ).toBeInTheDocument();
});

test("marks the current size", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-4b-mlc");
  render(<Chat />);

  const menu = await openMenu(user, "Model");

  const checked = menu
    .getAllByRole("menuitemradio")
    .filter((item) => item.getAttribute("aria-checked") === "true");
  expect(checked).toHaveLength(1);
  expect(
    within(menu.getByRole("group", { name: "Qwen3.5" })).getByRole(
      "menuitemradio",
      { checked: true },
    ),
  ).toHaveTextContent(/^4B/);
});

test("a size is disabled only when none of its builds runs here, and says why", async () => {
  const user = userEvent.setup();
  model.support = { ...FULL, wasm: false };
  render(<Chat />);

  const menu = await openMenu(user, "Model");

  const bonsai = within(menu.getByRole("group", { name: "Bonsai (1-bit)" }));
  for (const item of bonsai.getAllByRole("menuitemradio")) {
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveTextContent("Needs WebAssembly");
  }
  const qwen = within(menu.getByRole("group", { name: "Qwen3.5" }));
  for (const item of qwen.getAllByRole("menuitemradio")) {
    expect(item).not.toHaveAttribute("aria-disabled", "true");
  }
});

test("without a GPU every size with a CPU build stays selectable", async () => {
  const user = userEvent.setup();
  model.support = NO_GPU;
  render(<Chat />);

  const menu = await openMenu(user, "Model");

  const cpu = ["Qwen3.5", "Bonsai (1-bit)", "MiniCPM5"];
  for (const family of cpu) {
    const group = within(menu.getByRole("group", { name: family }));
    for (const item of group.getAllByRole("menuitemradio")) {
      expect(item).not.toHaveAttribute("aria-disabled", "true");
    }
  }
  const lfm = within(menu.getByRole("group", { name: "LFM3" }));
  for (const item of lfm.getAllByRole("menuitemradio")) {
    expect(item).toHaveAttribute("aria-disabled", "true");
  }
});

test("the engine menu offers only the builds that exist for the size", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  render(<Chat />);

  let menu = await openMenu(user, "Engine");
  const items = menu.getAllByRole("menuitemradio");
  expect(items).toHaveLength(3);
  expect(items[0]).toHaveAccessibleName("WebLLM 1.1 GB");
  expect(items[1]).toHaveAccessibleName("wllama 1.3 GB · Runs without WebGPU");
  expect(items[2]).toHaveAccessibleName("Transformers.js 1.5 GB");
  await user.keyboard("{Escape}");

  await choose(user, "Model", /^1.7B 250–290 MB/);
  menu = await openMenu(user, "Engine");
  expect(menu.getAllByRole("menuitemradio")).toHaveLength(2);
  expect(
    menu.queryByRole("menuitemradio", { name: /^WebLLM/ }),
  ).not.toBeInTheDocument();
});

test("the 1-bit Bonsai 4B offers wllama and Transformers.js, and loads on wllama from WebLLM", async () => {
  const user = userEvent.setup();
  render(<Chat />);

  await choose(user, "Model", /^4B 570–660 MB/);

  expect(opens()[1]?.id).toBe("bonsai-4b-gguf");
  const menu = await openMenu(user, "Engine");
  expect(menu.getAllByRole("menuitemradio")).toHaveLength(2);
  expect(
    menu.getByRole("menuitemradio", { name: /^Transformers.js 660 MB/ }),
  ).toBeInTheDocument();
});

test("the MiniCPM5 1B has only a wllama build, so picking it from WebLLM moves to wllama", async () => {
  const user = userEvent.setup();
  render(<Chat />);

  await choose(user, "Model", /^1B 690 MB/);

  expect(opens()[1]?.id).toBe("minicpm5-1b-gguf");
  const menu = await openMenu(user, "Engine");
  expect(menu.getAllByRole("menuitemradio")).toHaveLength(1);
  expect(
    menu.getByRole("menuitemradio", { name: /^wllama 690 MB/ }),
  ).toBeInTheDocument();
});

test("a saved choice of the removed Ternary-Bonsai build falls back to the default", () => {
  localStorage.setItem("chat-model", "ternary-bonsai-4b-onnx");

  render(<Chat />);

  expect(opens().map((open) => open.id)).toEqual(["bonsai-1.7b-gguf"]);
});

test("the engine menu greys out the builds this browser cannot run, with the reason", async () => {
  const user = userEvent.setup();
  model.support = { ...FULL, shaderF16: false };
  localStorage.setItem("chat-model", "qwen3.5-4b-gguf");
  render(<Chat />);

  const menu = await openMenu(user, "Engine");

  const webllm = menu.getByRole("menuitemradio", { name: /^WebLLM/ });
  expect(webllm).toHaveAttribute("aria-disabled", "true");
  expect(webllm).toHaveTextContent("Needs WebGPU with 16-bit float support");
  expect(
    menu.getByRole("menuitemradio", { name: /^wllama/ }),
  ).not.toHaveAttribute("aria-disabled", "true");
  expect(
    menu.getByRole("menuitemradio", { name: /^Transformers.js/ }),
  ).not.toHaveAttribute("aria-disabled", "true");
});

test("the 4B ONNX build is greyed out without WebGPU", async () => {
  const user = userEvent.setup();
  model.support = NO_GPU;
  localStorage.setItem("chat-model", "qwen3.5-4b-gguf");
  render(<Chat />);

  const menu = await openMenu(user, "Engine");

  const onnx = menu.getByRole("menuitemradio", { name: /^Transformers.js/ });
  expect(onnx).toHaveAttribute("aria-disabled", "true");
  expect(onnx).toHaveTextContent("Needs WebGPU and a usable GPU");
});

test("falls back to the default when the saved model is no longer offered", () => {
  localStorage.setItem("chat-model", "removed-model");

  render(<Chat />);

  expect(opens().map((open) => open.id)).toEqual(["bonsai-1.7b-gguf"]);
});

test("picking a size loads it on the same engine, remembers it, and keeps the conversation", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-gguf");
  render(<Chat />);
  await finish(opens()[0]);
  await user.type(screen.getByRole("textbox", { name: "Message" }), "Hello");
  await user.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Hi")).toBeInTheDocument();

  await choose(user, "Model", /^4B 2.4–3.1 GB/);

  expect(opens()[1]?.id).toBe("qwen3.5-4b-gguf");
  expect(screen.getByRole("textbox", { name: "Message" })).toBeDisabled();
  expect(screen.getByText("Hello")).toBeInTheDocument();
  expect(localStorage.getItem("chat-model")).toBe("qwen3.5-4b-gguf");
  expect(screen.getByRole("button", { name: "Model" })).toHaveTextContent(
    "Qwen3.5 4B",
  );
  expect(screen.getByRole("button", { name: "Engine" })).toHaveTextContent(
    "wllama",
  );
  await finish(opens()[1]);
  expect(screen.getByRole("textbox", { name: "Message" })).toBeEnabled();
});

test("switching away from a ready model and back before the second model reports progress stays loading until the new load resolves", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-gguf");
  render(<Chat />);
  const input = screen.getByRole("textbox", { name: "Message" });
  const chat = screen.getByTestId("chat");

  await finish(opens()[0]);
  expect(input).toBeEnabled();
  expect(chat).toHaveAttribute("data-model-ready", "true");

  await choose(user, "Model", /^4B 2.4–3.1 GB/);
  expect(opens()[1]?.id).toBe("qwen3.5-4b-gguf");
  expect(input).toBeDisabled();

  await choose(user, "Model", /^2B 1.1–1.5 GB/);
  expect(opens().map((open) => open.id)).toEqual([
    "qwen3.5-2b-gguf",
    "qwen3.5-4b-gguf",
    "qwen3.5-2b-gguf",
  ]);
  expect(input).toBeDisabled();
  expect(chat).toHaveAttribute("data-model-ready", "false");
  expect(
    screen.getByRole("progressbar", { name: "Model download" }),
  ).toHaveAttribute("aria-valuenow", "0");

  act(() => opens()[1]?.report(0.5, "Stale progress"));
  await finish(opens()[1]);
  expect(input).toBeDisabled();
  expect(
    screen.getByRole("progressbar", { name: "Model download" }),
  ).toHaveAttribute("aria-valuenow", "0");

  await finish(opens()[2]);
  expect(input).toBeEnabled();
  expect(chat).toHaveAttribute("data-model-ready", "true");
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});

test("picking a size the current engine does not offer moves to the first engine that does", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  render(<Chat />);

  await choose(user, "Model", /^1.7B 250–290 MB/);

  expect(opens()[1]?.id).toBe("bonsai-1.7b-gguf");
  expect(localStorage.getItem("chat-model")).toBe("bonsai-1.7b-gguf");
});

test("picking a size moves off an engine that cannot run it here", async () => {
  const user = userEvent.setup();
  model.support = NO_GPU;
  localStorage.setItem("chat-model", "qwen3.5-2b-onnx");
  render(<Chat />);

  await choose(user, "Model", /^4B 2.4–3.1 GB/);

  expect(opens()[1]?.id).toBe("qwen3.5-4b-gguf");
});

test("picking an engine loads the matching build and remembers it", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  render(<Chat />);

  await choose(user, "Engine", /^wllama/);

  expect(opens()[1]?.id).toBe("qwen3.5-2b-gguf");
  expect(localStorage.getItem("chat-model")).toBe("qwen3.5-2b-gguf");
  expect(screen.getByRole("button", { name: "Model" })).toHaveTextContent(
    "Qwen3.5 2B",
  );
  expect(screen.getByRole("button", { name: "Engine" })).toHaveTextContent(
    "wllama",
  );
});

test("starts on the model chosen last time, with its size and engine", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "bonsai-1.7b-onnx");

  render(<Chat />);

  expect(opens()[0]?.id).toBe("bonsai-1.7b-onnx");
  expect(screen.getByRole("button", { name: "Model" })).toHaveTextContent(
    "Bonsai (1-bit) 1.7B",
  );
  expect(screen.getByRole("button", { name: "Engine" })).toHaveTextContent(
    "Transformers.js",
  );
  const menu = await openMenu(user, "Engine");
  expect(
    menu.getByRole("menuitemradio", { name: /^Transformers.js/ }),
  ).toBeChecked();
});

test("shows why a model failed to load and lets the user pick another", async () => {
  render(<Chat />);

  await act(() => {
    opens()[0]?.fail(new Error("out of memory"));
    return Promise.resolve();
  });

  expect(screen.getByRole("alert")).toHaveTextContent("out of memory");
  expect(screen.getByRole("button", { name: "Model" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Engine" })).toBeEnabled();
});

test("thinking is off by default", () => {
  render(<Chat />);

  expect(screen.getByRole("button", { name: "Thinking" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(model.thinking).toBe(false);
});

test("the thinking switch turns thinking on and off, and remembers it", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  render(<Chat />);
  const toggle = screen.getByRole("button", { name: "Thinking" });

  await user.click(toggle);

  expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(model.thinking).toBe(true);
  expect(localStorage.getItem("chat-thinking")).toBe("true");

  await user.click(toggle);

  expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(model.thinking).toBe(false);
  expect(localStorage.getItem("chat-thinking")).toBe("false");
});

test("flipping the thinking switch does not load the model again", async () => {
  const user = userEvent.setup();
  render(<Chat />);
  await finish(opens()[0]);

  await user.click(screen.getByRole("button", { name: "Thinking" }));

  expect(opens()).toHaveLength(1);
  expect(screen.getByRole("textbox", { name: "Message" })).toBeEnabled();
});

test("starts with the thinking choice saved last time", () => {
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  localStorage.setItem("chat-thinking", "true");

  render(<Chat />);

  expect(screen.getByRole("button", { name: "Thinking" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(model.thinking).toBe(true);
});

test("the thinking switch is disabled for a model that cannot think, and says so", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-thinking", "true");
  localStorage.setItem("chat-model", "bonsai-8b-gguf");
  render(<Chat />);
  const toggle = screen.getByRole("button", { name: "Thinking" });

  expect(toggle).toHaveAttribute("aria-disabled", "true");
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(toggle).toHaveAccessibleDescription("This model cannot think");
  expect(screen.getByText("This model cannot think")).toBeVisible();
  await user.click(toggle);
  expect(localStorage.getItem("chat-thinking")).toBe("true");

  await choose(user, "Model", /^2B 1.4–1.6 GB/);

  expect(screen.getByRole("button", { name: "Thinking" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: "Thinking" })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("the reasoning of a model shows in the chat when thinking is on", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  render(<Chat />);
  await user.click(screen.getByRole("button", { name: "Thinking" }));
  await finish(opens()[0]);

  await user.type(screen.getByRole("textbox", { name: "Message" }), "Hello");
  await user.click(screen.getByRole("button", { name: "Send" }));

  const reasoning = await screen.findByRole("button", { name: /Thought/ });
  await user.click(reasoning);
  expect(await screen.findByText("secret deliberation")).toBeInTheDocument();
  expect(screen.getByText("Hi")).toBeInTheDocument();
});

test("without thinking the chat shows no reasoning", async () => {
  const user = userEvent.setup();
  render(<Chat />);
  await finish(opens()[0]);

  await user.type(screen.getByRole("textbox", { name: "Message" }), "Hello");
  await user.click(screen.getByRole("button", { name: "Send" }));

  expect(await screen.findByText("Hi")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Thought/ }),
  ).not.toBeInTheDocument();
});

test("loads the search model once, shows a quiet notice meanwhile, and marks the chat ready", async () => {
  render(<Chat />);

  expect(intents.loads).toHaveLength(1);
  expect(screen.getByText("Loading the search model…")).toBeInTheDocument();
  expect(screen.getByTestId("chat")).toHaveAttribute(
    "data-search-state",
    "loading",
  );

  await act(() => {
    intents.loads[0]?.resolve();
    return Promise.resolve();
  });

  expect(
    screen.queryByText("Loading the search model…"),
  ).not.toBeInTheDocument();
  expect(screen.getByTestId("chat")).toHaveAttribute(
    "data-search-state",
    "ready",
  );
  expect(intents.loads).toHaveLength(1);
});

test("says that only exact words are found when the search model fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(<Chat />);

  await act(() => {
    intents.loads[0]?.reject(new Error("no network"));
    return Promise.resolve();
  });

  expect(
    screen.getByText(
      "The search model could not be loaded. Only exact words are found.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByTestId("chat")).toHaveAttribute(
    "data-search-state",
    "failed",
  );
});

test("the chat is marked ready and idle once the model loaded", async () => {
  render(<Chat />);
  const chat = screen.getByTestId("chat");
  expect(chat).toHaveAttribute("data-model-ready", "false");

  await finish(opens()[0]);

  expect(chat).toHaveAttribute("data-model-ready", "true");
  expect(chat).toHaveAttribute("data-busy", "false");
});

test("the thinking switch is disabled while a reply streams", async () => {
  const user = userEvent.setup();
  localStorage.setItem("chat-model", "qwen3.5-2b-mlc");
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slowModel = new MockLanguageModelV4({
    doStream: async () => {
      await gate;
      return {
        stream: convertArrayToReadableStream([
          { type: "stream-start" as const, warnings: [] },
          { type: "text-start" as const, id: "t-1" },
          { type: "text-delta" as const, id: "t-1", delta: "Done" },
          { type: "text-end" as const, id: "t-1" },
          {
            type: "finish" as const,
            finishReason: { unified: "stop" as const, raw: "stop" },
            usage,
          },
        ]),
      };
    },
  });
  render(<Chat />);
  await finish(opens()[0], slowModel);
  const toggle = screen.getByRole("button", { name: "Thinking" });
  expect(toggle).not.toHaveAttribute("aria-disabled", "true");

  await user.type(screen.getByRole("textbox", { name: "Message" }), "Hello");
  await user.click(screen.getByRole("button", { name: "Send" }));

  expect(await screen.findByRole("button", { name: "Stop" })).toBeEnabled();
  expect(toggle).toHaveAttribute("aria-disabled", "true");
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-pressed", "false");

  release?.();
  expect(await screen.findByText("Done")).toBeInTheDocument();
  await waitFor(() =>
    expect(toggle).not.toHaveAttribute("aria-disabled", "true"),
  );
});
