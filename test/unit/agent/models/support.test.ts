import { afterEach, describe, expect, test, vi } from "vitest";
import {
  DEFAULT_MODEL_ID,
  ENGINES,
  findModel,
  findSize,
  MODELS,
  type Engine,
  type ModelOption,
} from "@/agent/models/catalog";
import {
  detectSupport,
  initialModelId,
  isSupported,
  pickBuild,
  sizeSupported,
  sizeUnsupportedReason,
  transformersDevice,
  unsupportedReason,
  type Support,
} from "@/agent/models/support";

afterEach(() => vi.unstubAllGlobals());

const full: Support = {
  webgpu: true,
  shaderF16: true,
  wasm: true,
};
const none: Support = {
  webgpu: false,
  shaderF16: false,
  wasm: true,
};

function model(id: string): ModelOption {
  const found = findModel(id);
  if (!found) throw new Error(`No model ${id}`);
  return found;
}

function adapter(features: string[]) {
  return { features: new Set(features) };
}

describe("detectSupport", () => {
  test("finds nothing without a navigator", async () => {
    vi.stubGlobal("navigator", undefined);

    expect(await detectSupport()).toEqual({
      webgpu: false,
      shaderF16: false,
      wasm: true,
    });
  });

  test("does not count navigator.gpu without an adapter", async () => {
    vi.stubGlobal("navigator", {
      gpu: { requestAdapter: () => Promise.resolve(null) },
    });

    expect(await detectSupport()).toMatchObject({
      webgpu: false,
      shaderF16: false,
    });
  });

  test("reads shader-f16 off the adapter", async () => {
    vi.stubGlobal("navigator", {
      gpu: { requestAdapter: () => Promise.resolve(adapter(["shader-f16"])) },
    });
    expect(await detectSupport()).toMatchObject({
      webgpu: true,
      shaderF16: true,
    });

    vi.stubGlobal("navigator", {
      gpu: { requestAdapter: () => Promise.resolve(adapter([])) },
    });
    expect(await detectSupport()).toMatchObject({
      webgpu: true,
      shaderF16: false,
    });
  });

  test("asks for the adapter the engines use", async () => {
    const requestAdapter = vi.fn(() => Promise.resolve(adapter([])));
    vi.stubGlobal("navigator", { gpu: { requestAdapter } });

    await detectSupport();

    expect(requestAdapter).toHaveBeenCalledWith({
      powerPreference: "high-performance",
    });
  });

  test("treats a failing requestAdapter as no GPU", async () => {
    vi.stubGlobal("navigator", {
      gpu: { requestAdapter: () => Promise.reject(new Error("blocked")) },
    });

    expect(await detectSupport()).toMatchObject({ webgpu: false });
  });

  test("treats an insecure context as no GPU", async () => {
    const requestAdapter = vi.fn(() => Promise.resolve(adapter([])));
    vi.stubGlobal("navigator", { gpu: { requestAdapter } });
    vi.stubGlobal("isSecureContext", false);

    expect(await detectSupport()).toMatchObject({ webgpu: false });
    expect(requestAdapter).not.toHaveBeenCalled();
  });

  test("reports WebAssembly", async () => {
    vi.stubGlobal("WebAssembly", undefined);

    expect((await detectSupport()).wasm).toBe(false);
  });
});

describe("isSupported and unsupportedReason", () => {
  const GPU = "Needs WebGPU and a usable GPU";
  const F16 = "Needs WebGPU with 16-bit float support";
  const noF16 = { ...full, shaderF16: false };

  // model, support, reason it cannot run (undefined when it can)
  test.each<[string, string, Support, string | undefined]>([
    ["WebLLM", "qwen3.5-2b-mlc", full, undefined],
    ["WebLLM", "qwen3.5-2b-mlc", noF16, F16],
    ["WebLLM", "qwen3.5-2b-mlc", none, GPU],
    ["1-bit ONNX", "bonsai-1.7b-onnx", full, undefined],
    ["1-bit ONNX", "bonsai-1.7b-onnx", none, undefined],
    ["1-bit ONNX", "bonsai-8b-onnx", noF16, undefined],
    [
      "1-bit ONNX",
      "bonsai-1.7b-onnx",
      { ...none, wasm: false },
      "Needs WebAssembly",
    ],
    ["1-bit ONNX", "bonsai-4b-onnx", none, undefined],
    ["4-bit ONNX", "qwen3.5-2b-onnx", none, undefined],
    ["4-bit ONNX", "qwen3.5-4b-onnx", none, GPU],
    ["4-bit ONNX", "qwen3.5-4b-onnx", noF16, undefined],
    ["WebLLM", "qwen3.5-0.8b-mlc", noF16, F16],
    ["16-bit ONNX", "lfm3-1.7b-onnx", full, undefined],
    ["16-bit ONNX", "lfm3-1.7b-onnx", noF16, F16],
    ["16-bit ONNX", "lfm3-1.7b-onnx", none, GPU],
    ["wllama", "qwen3.5-2b-gguf", none, undefined],
    [
      "wllama",
      "qwen3.5-2b-gguf",
      { ...none, wasm: false },
      "Needs WebAssembly",
    ],
  ])("%s %s with %j", (_engine, id, support, reason) => {
    expect(unsupportedReason(model(id), support)).toBe(reason);
    expect(isSupported(model(id), support)).toBe(reason === undefined);
  });

  test("with everything available, every model runs", () => {
    expect(MODELS.filter((m) => !isSupported(m, full))).toEqual([]);
  });

  test("without a GPU only the CPU models run", () => {
    expect(MODELS.filter((m) => isSupported(m, none)).map((m) => m.id)).toEqual(
      [
        "qwen3.5-0.8b-gguf",
        "qwen3.5-0.8b-onnx",
        "qwen3.5-2b-gguf",
        "qwen3.5-2b-onnx",
        "qwen3.5-4b-gguf",
        "bonsai-1.7b-gguf",
        "bonsai-1.7b-onnx",
        "bonsai-4b-gguf",
        "bonsai-4b-onnx",
        "bonsai-8b-gguf",
        "bonsai-8b-onnx",
        "minicpm5-1b-gguf",
        "minicpm5-2b-gguf",
      ],
    );
  });
});

describe("transformersDevice", () => {
  test.each<[string, string, Support, string]>([
    ["needs a GPU, GPU present", "lfm3-1.7b-onnx", full, "webgpu"],
    ["needs a GPU, no GPU", "lfm3-1.7b-onnx", none, "webgpu"],
    ["runs on the CPU, GPU present", "bonsai-1.7b-onnx", full, "webgpu"],
    ["runs on the CPU, no GPU", "bonsai-1.7b-onnx", none, "wasm"],
  ])("model that %s runs on %s", (_case, id, support, device) => {
    expect(transformersDevice(model(id), support)).toBe(device);
  });
});

describe("initialModelId", () => {
  test("starts on a saved model that runs here", () => {
    expect(initialModelId("bonsai-8b-gguf", full)).toBe("bonsai-8b-gguf");
    expect(initialModelId("bonsai-8b-gguf", none)).toBe("bonsai-8b-gguf");
  });

  test("falls back to the default when the saved model was removed from the catalog", () => {
    expect(initialModelId("ternary-bonsai-4b-onnx", full)).toBe(
      DEFAULT_MODEL_ID,
    );
    expect(initialModelId("ternary-bonsai-4b-onnx", none)).toBe(
      DEFAULT_MODEL_ID,
    );
  });

  test("falls back to the default when nothing usable is saved", () => {
    expect(initialModelId("removed-model", full)).toBe(DEFAULT_MODEL_ID);
    expect(initialModelId(null, full)).toBe(DEFAULT_MODEL_ID);
    expect(initialModelId(undefined, full)).toBe(DEFAULT_MODEL_ID);
  });

  test("starts on the default CPU model without WebGPU or without shader-f16", () => {
    expect(initialModelId("qwen3.5-4b-mlc", none)).toBe(DEFAULT_MODEL_ID);
    expect(initialModelId(null, { ...full, shaderF16: false })).toBe(
      DEFAULT_MODEL_ID,
    );
    expect(
      initialModelId("qwen3.5-4b-mlc", { ...full, shaderF16: false }),
    ).toBe(DEFAULT_MODEL_ID);
  });

  test("starts on the default even when it cannot run here", () => {
    expect(initialModelId(null, { ...none, wasm: false })).toBe(
      DEFAULT_MODEL_ID,
    );
  });

  test("keeps a saved model that runs on the CPU when shader-f16 is missing", () => {
    expect(
      initialModelId("bonsai-1.7b-onnx", { ...full, shaderF16: false }),
    ).toBe("bonsai-1.7b-onnx");
  });
});

function size(id: string) {
  const found = findSize(id);
  if (!found) throw new Error(`No size for ${id}`);
  return found;
}

describe("pickBuild", () => {
  const noF16 = { ...full, shaderF16: false };
  const noWasm = { ...full, wasm: false };

  test("keeps the current engine when the size has a build for it that runs", () => {
    for (const engine of ENGINES) {
      expect(pickBuild(size("qwen3.5-4b-mlc"), engine, full).engine).toBe(
        engine,
      );
    }
  });

  test("falls back to the first build that runs, in the order of ENGINES", () => {
    const fourB = size("qwen3.5-4b-mlc");
    expect(pickBuild(fourB, "web-llm", noF16).id).toBe("qwen3.5-4b-gguf");
    expect(pickBuild(fourB, "transformers-js", none).id).toBe(
      "qwen3.5-4b-gguf",
    );
    expect(pickBuild(fourB, "web-llm", { ...noF16, wasm: false })).toBe(
      fourB.builds[0],
    );
  });

  test("moves to WebLLM without WebAssembly, which no CPU engine can do", () => {
    expect(pickBuild(size("qwen3.5-2b-gguf"), "wllama", noWasm).id).toBe(
      "qwen3.5-2b-mlc",
    );
    expect(
      pickBuild(size("qwen3.5-2b-onnx"), "transformers-js", noWasm).id,
    ).toBe("qwen3.5-2b-mlc");
  });

  test("keeps the engine for a size with a single build", () => {
    const onnx = model("bonsai-4b-onnx");
    const single = { ...size("bonsai-4b-onnx"), builds: [onnx] };
    expect(pickBuild(single, "web-llm", full)).toBe(onnx);
    expect(pickBuild(single, "wllama", none)).toBe(onnx);
  });

  test("returns the first build when none runs", () => {
    const nothing: Support = { webgpu: false, shaderF16: false, wasm: false };
    const single = size("minicpm5-1b-gguf");
    expect(pickBuild(single, "transformers-js", nothing)).toBe(
      single.builds[0],
    );
  });

  test("never returns a build the browser cannot run when another runs", () => {
    const engines: Engine[] = [...ENGINES];
    for (const support of [full, noF16, none, noWasm]) {
      for (const candidate of new Set(MODELS.map((m) => findSize(m.id)))) {
        if (!candidate || !sizeSupported(candidate, support)) continue;
        for (const engine of engines) {
          expect(
            isSupported(pickBuild(candidate, engine, support), support),
          ).toBe(true);
        }
      }
    }
  });
});

describe("sizeSupported", () => {
  const nothing: Support = { webgpu: false, shaderF16: false, wasm: false };

  test("is true when any build runs", () => {
    expect(sizeSupported(size("qwen3.5-4b-mlc"), none)).toBe(true);
    expect(sizeUnsupportedReason(size("qwen3.5-4b-mlc"), none)).toBeUndefined();
    expect(sizeSupported(size("bonsai-4b-onnx"), none)).toBe(true);
  });

  test("is false with the reason of the build that needs the least when none runs", () => {
    expect(sizeSupported(size("qwen3.5-4b-mlc"), nothing)).toBe(false);
    expect(sizeUnsupportedReason(size("qwen3.5-4b-mlc"), nothing)).toBe(
      "Needs WebAssembly",
    );
    expect(sizeSupported(size("minicpm5-1b-gguf"), nothing)).toBe(false);
    expect(sizeUnsupportedReason(size("bonsai-4b-onnx"), nothing)).toBe(
      "Needs WebAssembly",
    );
  });

  test("blames WebAssembly, not 16-bit floats, when the GPU lacks shader-f16 and WebAssembly is missing", () => {
    const support: Support = { webgpu: true, shaderF16: false, wasm: false };
    expect(sizeUnsupportedReason(size("qwen3.5-4b-mlc"), support)).toBe(
      "Needs WebAssembly",
    );
    expect(sizeUnsupportedReason(size("minicpm5-1b-gguf"), support)).toBe(
      "Needs WebAssembly",
    );
  });
});
