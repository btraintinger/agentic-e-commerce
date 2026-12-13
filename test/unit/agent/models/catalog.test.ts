import { describe, expect, test } from "vitest";
import {
  DEFAULT_MODEL_ID,
  downloadRange,
  ENGINES,
  FAMILIES,
  findModel,
  findSize,
  MODELS,
  modelSizes,
} from "@/agent/models/catalog";

test("model ids are unique", () => {
  const ids = MODELS.map((model) => model.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test("the default exists and runs on the CPU", () => {
  expect(findModel(DEFAULT_MODEL_ID)?.engine).toBe("wllama");
});

test("every ONNX model names its quantization", () => {
  for (const model of MODELS.filter((m) => m.engine === "transformers-js")) {
    expect(model.dtype, model.id).toBeTruthy();
  }
});

test("GGUF models point at a file on Hugging Face", () => {
  for (const model of MODELS.filter((m) => m.engine === "wllama")) {
    expect(model.source, model.id).toMatch(/^hf:[^/]+\/[^/]+\/.+\.gguf$/);
  }
});

test("a model that computes in 16-bit floats says it needs shader-f16", () => {
  for (const model of MODELS) {
    const computesInF16 = /f16/.test(model.dtype ?? model.source);
    expect(model.needsGpu === "webgpu-f16", model.id).toBe(computesInF16);
  }
});

test("only the WebLLM and Transformers.js models can ask for a GPU", () => {
  for (const model of MODELS.filter((m) => m.needsGpu)) {
    expect(["web-llm", "transformers-js"], model.id).toContain(model.engine);
  }
  for (const model of MODELS.filter((m) => m.engine === "web-llm")) {
    expect(model.needsGpu, model.id).toBeDefined();
  }
});

test("every model belongs to a known family and has a size", () => {
  for (const model of MODELS) {
    expect(FAMILIES, model.id).toContain(model.family);
    expect(model.params, model.id).toBeGreaterThan(0);
  }
});

test("a family, size and engine identify one build", () => {
  const keys = MODELS.map((m) => `${m.family}|${m.params}|${m.engine}`);
  expect(new Set(keys).size).toBe(keys.length);
});

test("the label is the family and the size", () => {
  expect(findModel("qwen3.5-4b-mlc")?.label).toBe("Qwen3.5 4B");
  expect(findModel("bonsai-1.7b-onnx")?.label).toBe("Bonsai (1-bit) 1.7B");
});

describe("modelSizes", () => {
  test("lists the families in order and the sizes of a family ascending", () => {
    const sizes = modelSizes();
    const families = sizes.map((s) => s.family);
    expect([...new Set(families)]).toEqual(
      FAMILIES.filter((f) => families.includes(f)),
    );
    expect(families).toEqual(
      [...families].sort((a, b) => FAMILIES.indexOf(a) - FAMILIES.indexOf(b)),
    );
    for (const family of FAMILIES) {
      const params = sizes
        .filter((s) => s.family === family)
        .map((s) => s.params);
      expect(params, family).toEqual([...params].sort((a, b) => a - b));
    }
  });

  test("lists the Qwen3.5 sizes first, smallest first", () => {
    expect(modelSizes().map((s) => s.label)).toEqual([
      "Qwen3.5 0.8B",
      "Qwen3.5 2B",
      "Qwen3.5 4B",
      "Bonsai (1-bit) 1.7B",
      "Bonsai (1-bit) 4B",
      "Bonsai (1-bit) 8B",
      "MiniCPM5 1B",
      "MiniCPM5 2B",
      "LFM3 1.7B",
    ]);
  });

  test("holds every build once, in the order of ENGINES", () => {
    const ids = modelSizes().flatMap((s) => s.builds.map((b) => b.id));
    expect([...ids].sort()).toEqual(MODELS.map((m) => m.id).sort());
    for (const size of modelSizes()) {
      const engines = size.builds.map((b) => ENGINES.indexOf(b.engine));
      expect(engines, size.key).toEqual([...engines].sort((a, b) => a - b));
      for (const build of size.builds) expect(build.label).toBe(size.label);
    }
  });

  test("findSize finds the size of a build id", () => {
    expect(findSize("qwen3.5-4b-gguf")?.label).toBe("Qwen3.5 4B");
    expect(findSize("qwen3.5-4b-gguf")?.builds.map((b) => b.engine)).toEqual([
      "web-llm",
      "wllama",
      "transformers-js",
    ]);
    expect(findSize("nope")).toBeUndefined();
  });
});

test("the 4B ONNX build of Qwen3.5 needs a GPU, the smaller ones run on the CPU", () => {
  expect(findModel("qwen3.5-4b-onnx")?.needsGpu).toBe("webgpu");
  expect(findModel("qwen3.5-2b-onnx")?.needsGpu).toBeUndefined();
  expect(findModel("qwen3.5-0.8b-onnx")?.needsGpu).toBeUndefined();
});

test("the Bonsai family has the 1.7B, 4B and 8B sizes, each for wllama and Transformers.js", () => {
  const sizes = modelSizes().filter((s) => s.family === "Bonsai (1-bit)");
  expect(sizes.map((s) => s.params)).toEqual([1.7, 4, 8]);
  for (const size of sizes) {
    expect(
      size.builds.map((b) => b.engine),
      size.key,
    ).toEqual(["wllama", "transformers-js"]);
  }
});

test("the old Ternary-Bonsai build is gone", () => {
  expect(findModel("ternary-bonsai-4b-onnx")).toBeUndefined();
  expect(FAMILIES).not.toContain("Ternary-Bonsai");
  expect(MODELS.some((m) => m.family.startsWith("Ternary"))).toBe(false);
});

test("MiniCPM5 has a 1B build for wllama and a 2B build for WebLLM and wllama", () => {
  const sizes = modelSizes().filter((s) => s.family === "MiniCPM5");
  expect(sizes.map((s) => s.label)).toEqual(["MiniCPM5 1B", "MiniCPM5 2B"]);
  expect(sizes[0]?.builds.map((b) => b.id)).toEqual(["minicpm5-1b-gguf"]);
  expect(sizes[1]?.builds.map((b) => b.id)).toEqual([
    "minicpm5-2b-mlc",
    "minicpm5-2b-gguf",
  ]);
  for (const build of sizes.flatMap((s) => s.builds)) {
    expect(build.thinking, build.id).toBe(true);
  }
});

describe("downloadRange", () => {
  test("returns the single size when there is one build or equal sizes", () => {
    const single = findSize("minicpm5-1b-gguf");
    expect(single).toBeDefined();
    expect(downloadRange(single!)).toBe("690 MB");
    expect(
      downloadRange({ builds: [{ size: "1.1 GB" }, { size: "1.1 GB" }] }),
    ).toBe("1.1 GB");
    expect(downloadRange({ builds: [] })).toBe("");
  });

  test("shares the unit when min and max use the same unit", () => {
    expect(downloadRange(findSize("qwen3.5-0.8b-mlc")!)).toBe("450–650 MB");
    expect(downloadRange(findSize("qwen3.5-4b-mlc")!)).toBe("2.4–3.1 GB");
  });

  test("keeps both units and sorts MB before GB when units differ", () => {
    expect(
      downloadRange({
        builds: [{ size: "1.2 GB" }, { size: "800 MB" }, { size: "950 MB" }],
      }),
    ).toBe("800 MB–1.2 GB");
  });
});
