import { streamText } from "ai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mockTextModel } from "../../../support/mock-model";

const engines = vi.hoisted(
  (): {
    webLLM: unknown;
    wllama: unknown;
    transformers: unknown;
    unload: () => Promise<void>;
    terminate: () => void;
    created: string[];
    transformersOptions: unknown[];
  } => ({
    webLLM: undefined,
    wllama: undefined,
    transformers: undefined,
    unload: vi.fn(() => Promise.resolve()),
    terminate: vi.fn(),
    created: [],
    transformersOptions: [],
  }),
);

function loadable(model: unknown) {
  return Object.assign(model as object, {
    createSessionWithProgress: vi.fn(() => Promise.resolve()),
  });
}

vi.mock("@browser-ai/web-llm", () => ({
  webLLM: vi.fn((id: string) => {
    engines.created.push(id);
    return engines.webLLM;
  }),
}));
vi.mock("@browser-ai/wllama", () => ({
  wllama: (id: string) => {
    engines.created.push(id);
    return Object.assign(engines.wllama as object, {
      unload: engines.unload,
    });
  },
}));
vi.mock("@browser-ai/transformers-js", () => ({
  transformersJS: (id: string, options: unknown) => {
    engines.created.push(id);
    engines.transformersOptions.push(options);
    return engines.transformers;
  },
}));

beforeEach(() => {
  vi.resetModules();
  engines.created.length = 0;
  engines.transformersOptions.length = 0;
  vi.mocked(engines.unload).mockClear();
  vi.mocked(engines.terminate).mockClear();
  vi.stubGlobal(
    "Worker",
    class {
      terminate = engines.terminate;
    },
  );
  engines.webLLM = loadable(mockTextModel(["Hi"]));
  engines.wllama = loadable(mockTextModel(["Hi"]));
  engines.transformers = loadable(mockTextModel(["Hi"]));
});

afterEach(() => vi.unstubAllGlobals());

async function ask(model: Awaited<ReturnType<typeof open>>) {
  const result = streamText({ model, prompt: "Hello" });
  await result.consumeStream();
}

async function open(id: string) {
  const { openModel } = await import("@/agent/models/session");
  return openModel(id, () => {});
}

test.each([
  [
    "qwen3.5-2b-mlc",
    "webLLM",
    { "web-llm": { extra_body: { enable_thinking: false } } },
    { "web-llm": { extra_body: { enable_thinking: true } } },
  ],
  [
    "qwen3.5-2b-gguf",
    "wllama",
    { wllama: { enableThinking: false } },
    { wllama: { enableThinking: true } },
  ],
  [
    "lfm3-1.7b-onnx",
    "transformers",
    { "transformers-js": { enableThinking: false } },
    { "transformers-js": { enableThinking: true } },
  ],
] as const)(
  "%s asks the model not to think, and to think once switched on",
  async (id, engine, off, on) => {
    const mock = engines[engine] as ReturnType<typeof mockTextModel>;
    const { setThinking } = await import("@/agent/models/session");
    const model = await open(id);

    await ask(model);
    setThinking(true);
    await ask(model);
    setThinking(false);
    await ask(model);

    expect(mock.doStreamCalls.map((call) => call.providerOptions)).toEqual([
      off,
      on,
      off,
    ]);
  },
);

test("flipping the switch changes the next request without creating the model again", async () => {
  const { setThinking } = await import("@/agent/models/session");
  const model = await open("qwen3.5-2b-gguf");
  const mock = engines.wllama as ReturnType<typeof mockTextModel>;

  setThinking(true);
  await ask(model);
  const reopened = await open("qwen3.5-2b-gguf");

  expect(reopened).toBe(model);
  expect(engines.created).toEqual([
    "hf:unsloth/Qwen3.5-2B-GGUF/Qwen3.5-2B-Q4_K_M.gguf",
  ]);
  expect(mock.doStreamCalls[0]?.providerOptions).toEqual({
    wllama: { enableThinking: true },
  });
});

test("a model that cannot think is never asked to", async () => {
  const { setThinking } = await import("@/agent/models/session");
  setThinking(true);

  await ask(await open("bonsai-1.7b-onnx"));

  expect(
    (engines.transformers as ReturnType<typeof mockTextModel>).doStreamCalls[0]
      ?.providerOptions,
  ).toEqual({ "transformers-js": { enableThinking: false } });
});

// The adapter `navigator.gpu` hands out, or null for a browser without a usable GPU.
function stubGpu(adapter: object | null) {
  vi.stubGlobal("navigator", {
    gpu: { requestAdapter: () => Promise.resolve(adapter) },
  });
}

test.each<[string, string, object | null, string]>([
  ["needs a GPU, GPU present", "lfm3-1.7b-onnx", {}, "webgpu"],
  ["needs a GPU, no GPU", "lfm3-1.7b-onnx", null, "webgpu"],
  ["runs on the CPU, GPU present", "bonsai-1.7b-onnx", {}, "webgpu"],
  ["runs on the CPU, no GPU", "bonsai-1.7b-onnx", null, "wasm"],
])(
  "Transformers.js model that %s: device %s",
  async (_case, id, adapter, device) => {
    stubGpu(adapter && { features: new Set() });

    await open(id);

    expect(engines.transformersOptions).toEqual([
      expect.objectContaining({ device }),
    ]);
  },
);

test("splits the think block from the answer, even across chunk boundaries", async () => {
  engines.webLLM = loadable(
    mockTextModel([
      "<th",
      "ink>\nThe student",
      " wants a bag.\n</thi",
      "nk>\n\nTry the ",
      "backpack.",
    ]),
  );

  const result = streamText({
    model: await open("qwen3.5-2b-mlc"),
    prompt: "Hello",
  });
  const types: string[] = [];
  for await (const part of result.fullStream) types.push(part.type);

  expect(await result.reasoningText).toBe("\nThe student wants a bag.\n");
  expect((await result.text).trim()).toBe("Try the backpack.");
  expect(types.indexOf("reasoning-start")).toBeLessThan(
    types.indexOf("text-start"),
  );
  expect(types).toContain("reasoning-end");
});

async function run(model: Awaited<ReturnType<typeof open>>) {
  const result = streamText({ model, prompt: "Hello" });
  const types: string[] = [];
  for await (const part of result.fullStream) types.push(part.type);
  return {
    types,
    reasoning: await result.reasoningText,
    text: (await result.text).trim(),
  };
}

const CLOSE_ONLY = ["step one", " two</thi", "nk>", "\n\nAnswer"];

test("Transformers.js with thinking on: the prompt opened the think block, so the output up to </think> is reasoning", async () => {
  engines.transformers = loadable(mockTextModel(CLOSE_ONLY));
  const { setThinking } = await import("@/agent/models/session");
  setThinking(true);

  const result = await run(await open("lfm3-1.7b-onnx"));

  expect(result.reasoning).toBe("step one two");
  expect(result.text).toBe("Answer");
  expect(result.types.indexOf("reasoning-start")).toBeLessThan(
    result.types.indexOf("text-start"),
  );
  expect(result.types).toContain("reasoning-end");
});

test("wllama with thinking on: llama.cpp hands the opened think tag back, so the reply carries its own block", async () => {
  engines.wllama = loadable(
    mockTextModel(["<th", "ink>\nstep one", " two</thi", "nk>\n\nAnswer"]),
  );
  const { setThinking } = await import("@/agent/models/session");
  setThinking(true);

  const result = await run(await open("qwen3.5-2b-gguf"));

  expect(result.reasoning).toBe("\nstep one two");
  expect(result.text).toBe("Answer");
});

test("WebLLM with thinking on writes its own think block, which is split off as usual", async () => {
  engines.webLLM = loadable(
    mockTextModel(["<think>\nwants a bag.\n</thi", "nk>\n\nTry the backpack."]),
  );
  const { setThinking } = await import("@/agent/models/session");
  setThinking(true);

  const result = await run(await open("qwen3.5-2b-mlc"));

  expect(result.reasoning).toBe("\nwants a bag.\n");
  expect(result.text).toBe("Try the backpack.");
});

test("WebLLM with thinking on and an answer without a think block has no reasoning", async () => {
  engines.webLLM = loadable(mockTextModel(["Just an answer."]));
  const { setThinking } = await import("@/agent/models/session");
  setThinking(true);

  const result = await run(await open("qwen3.5-2b-mlc"));

  expect(result.reasoning).toBeUndefined();
  expect(result.text).toBe("Just an answer.");
});

test("with thinking off an answer is not read as reasoning", async () => {
  engines.wllama = loadable(mockTextModel(["Just an answer."]));

  const result = await run(await open("qwen3.5-2b-gguf"));

  expect(result.reasoning).toBeUndefined();
  expect(result.text).toBe("Just an answer.");
});

test("with thinking off a think block that streams is still split off", async () => {
  engines.wllama = loadable(mockTextModel(["<think>why</think>", "Because."]));

  const result = await run(await open("qwen3.5-2b-gguf"));

  expect(result.reasoning).toBe("why");
  expect(result.text).toBe("Because.");
});

test("a model that cannot think is read as plain text even with thinking on", async () => {
  engines.transformers = loadable(mockTextModel(["Just an answer."]));
  const { setThinking } = await import("@/agent/models/session");
  setThinking(true);

  const result = await run(await open("bonsai-1.7b-onnx"));

  expect(result.reasoning).toBeUndefined();
  expect(result.text).toBe("Just an answer.");
});

test("the same model reads each request by the switch at that request", async () => {
  const { setThinking } = await import("@/agent/models/session");
  const model = await open("lfm3-1.7b-onnx");
  const mock = engines.transformers as ReturnType<typeof mockTextModel>;
  mock.doStream = mockTextModel(CLOSE_ONLY).doStream;

  setThinking(true);
  const on = await run(model);
  mock.doStream = mockTextModel(["Plain."]).doStream;
  setThinking(false);
  const off = await run(model);

  expect(on.reasoning).toBe("step one two");
  expect(off.reasoning).toBeUndefined();
  expect(off.text).toBe("Plain.");
});

test("an answer without a think block has no reasoning", async () => {
  engines.webLLM = loadable(mockTextModel(["Just ", "an answer."]));

  const result = streamText({
    model: await open("qwen3.5-2b-mlc"),
    prompt: "Hello",
  });

  expect(await result.text).toBe("Just an answer.");
  expect(await result.reasoningText).toBeUndefined();
});

test("opening the active model again loads it only once", async () => {
  const { openModel } = await import("@/agent/models/session");

  await Promise.all([
    openModel("qwen3.5-2b-mlc", () => {}),
    openModel("qwen3.5-2b-mlc", () => {}),
  ]);

  expect(engines.created).toEqual(["Qwen3.5-2B-q4f16_1-MLC"]);
  expect(
    (engines.webLLM as ReturnType<typeof loadable>).createSessionWithProgress,
  ).toHaveBeenCalledTimes(1);
});

test("switching frees the previous model before the next one is created", async () => {
  const { openModel } = await import("@/agent/models/session");

  await openModel("qwen3.5-2b-gguf", () => {});
  expect(engines.unload).not.toHaveBeenCalled();
  await openModel("qwen3.5-2b-mlc", () => {});

  expect(engines.unload).toHaveBeenCalledTimes(1);
  expect(engines.created).toEqual([
    "hf:unsloth/Qwen3.5-2B-GGUF/Qwen3.5-2B-Q4_K_M.gguf",
    "Qwen3.5-2B-q4f16_1-MLC",
  ]);
});

test("switching away from a model that is still downloading does not wait for the download", async () => {
  const wllamaModel = engines.wllama as ReturnType<typeof loadable>;
  wllamaModel.createSessionWithProgress.mockReturnValue(new Promise(() => {}));
  vi.mocked(engines.unload).mockReturnValue(new Promise(() => {}));
  const { openModel } = await import("@/agent/models/session");

  void openModel("qwen3.5-2b-gguf", () => {}).catch(() => undefined);
  await vi.waitFor(() =>
    expect(wllamaModel.createSessionWithProgress).toHaveBeenCalled(),
  );
  await openModel("qwen3.5-2b-mlc", () => {});

  expect(engines.unload).toHaveBeenCalledTimes(1);
  expect(engines.created).toContain("Qwen3.5-2B-q4f16_1-MLC");
});

test("switching away from a worker model ends its worker", async () => {
  const { openModel } = await import("@/agent/models/session");

  await openModel("qwen3.5-2b-mlc", () => {});
  await openModel("qwen3.5-2b-gguf", () => {});

  expect(engines.terminate).toHaveBeenCalledTimes(1);
});

test("a failed load can be retried", async () => {
  const webLLM = engines.webLLM as ReturnType<typeof loadable>;
  webLLM.createSessionWithProgress.mockRejectedValueOnce(new Error("no gpu"));
  const { openModel } = await import("@/agent/models/session");

  await expect(openModel("qwen3.5-2b-mlc", () => {})).rejects.toThrow("no gpu");
  await openModel("qwen3.5-2b-mlc", () => {});

  expect(webLLM.createSessionWithProgress).toHaveBeenCalledTimes(2);
});

test("an unknown model is rejected", async () => {
  const { openModel } = await import("@/agent/models/session");

  await expect(openModel("nope", () => {})).rejects.toThrow("Unknown model");
});

test("a model that was replaced while it waited is not downloaded", async () => {
  const { openModel } = await import("@/agent/models/session");

  const first = openModel("qwen3.5-2b-gguf", () => {});
  const second = openModel("qwen3.5-2b-mlc", () => {});
  const results = await Promise.allSettled([first, second]);

  expect(results[0]?.status).toBe("rejected");
  expect(results[1]?.status).toBe("fulfilled");
  expect(
    (engines.wllama as ReturnType<typeof loadable>).createSessionWithProgress,
  ).not.toHaveBeenCalled();
});

test("a worker is ended when its engine cannot be created", async () => {
  const { webLLM } = await import("@browser-ai/web-llm");
  vi.mocked(webLLM).mockImplementationOnce(() => {
    throw new Error("bad config");
  });
  const { openModel } = await import("@/agent/models/session");

  await expect(openModel("qwen3.5-2b-mlc", () => {})).rejects.toThrow(
    "bad config",
  );

  expect(engines.terminate).toHaveBeenCalledTimes(1);
});
