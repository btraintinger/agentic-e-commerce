export type Engine = "web-llm" | "wllama" | "transformers-js";

export type ModelOption = {
  id: string;
  /** The model family, one of `FAMILIES`. */
  family: string;
  /** Parameters in billions, for sorting and for the label. */
  params: number;
  /** The family and size, such as `Qwen3.5 4B`; the same for every build of a size. */
  label: string;
  engine: Engine;
  /** MLC model id, `hf:owner/repo/file.gguf`, or an ONNX repository. */
  source: string;
  /** ONNX quantization, for transformers-js only. */
  dtype?: string;
  /**
   * The GPU the model needs. `webgpu-f16` is WebGPU with the `shader-f16`
   * feature, for models that compute in 16-bit floats. A model that needs a GPU
   * never runs on WebAssembly. Leave it out only for models that also run on
   * the CPU, which WebLLM models never do.
   */
  needsGpu?: "webgpu" | "webgpu-f16";
  size: string;
  note?: string;
  /** The chat template can switch thinking on; false when it always answers without. */
  thinking: boolean;
};

type ModelEntry = Omit<ModelOption, "label">;

/** The model families in the order the model selector lists them. */
export const FAMILIES: readonly string[] = [
  "Qwen3.5",
  "Bonsai (1-bit)",
  "MiniCPM5",
  "LFM3",
];

/** The engines in the order the engine selector lists them. */
export const ENGINES: readonly Engine[] = [
  "web-llm",
  "wllama",
  "transformers-js",
];

export const ENGINE_LABELS: Record<Engine, string> = {
  "web-llm": "WebLLM",
  wllama: "wllama",
  "transformers-js": "Transformers.js",
};

const ENTRIES: readonly ModelEntry[] = [
  {
    id: "qwen3.5-0.8b-mlc",
    family: "Qwen3.5",
    params: 0.8,
    engine: "web-llm",
    needsGpu: "webgpu-f16",
    source: "Qwen3.5-0.8B-q4f16_1-MLC",
    size: "450 MB",
    thinking: true,
  },
  {
    id: "qwen3.5-0.8b-gguf",
    family: "Qwen3.5",
    params: 0.8,
    engine: "wllama",
    source: "hf:unsloth/Qwen3.5-0.8B-GGUF/Qwen3.5-0.8B-Q4_K_M.gguf",
    size: "530 MB",
    note: "Runs without WebGPU",
    thinking: true,
  },
  {
    id: "qwen3.5-0.8b-onnx",
    family: "Qwen3.5",
    params: 0.8,
    engine: "transformers-js",
    source: "onnx-community/Qwen3.5-0.8B-ONNX",
    dtype: "q4",
    size: "650 MB",
    note: "Runs without WebGPU",
    thinking: true,
  },
  {
    id: "qwen3.5-2b-mlc",
    family: "Qwen3.5",
    params: 2,
    engine: "web-llm",
    needsGpu: "webgpu-f16",
    source: "Qwen3.5-2B-q4f16_1-MLC",
    size: "1.1 GB",
    thinking: true,
  },
  {
    id: "qwen3.5-2b-gguf",
    family: "Qwen3.5",
    params: 2,
    engine: "wllama",
    source: "hf:unsloth/Qwen3.5-2B-GGUF/Qwen3.5-2B-Q4_K_M.gguf",
    size: "1.3 GB",
    note: "Runs without WebGPU",
    thinking: true,
  },
  {
    id: "qwen3.5-2b-onnx",
    family: "Qwen3.5",
    params: 2,
    engine: "transformers-js",
    source: "onnx-community/Qwen3.5-2B-ONNX",
    dtype: "q4",
    size: "1.5 GB",
    thinking: true,
  },
  {
    id: "qwen3.5-4b-mlc",
    family: "Qwen3.5",
    params: 4,
    engine: "web-llm",
    needsGpu: "webgpu-f16",
    source: "Qwen3.5-4B-q4f16_1-MLC",
    size: "2.4 GB",
    thinking: true,
  },
  {
    id: "qwen3.5-4b-gguf",
    family: "Qwen3.5",
    params: 4,
    engine: "wllama",
    source:
      "hf:888rok/Qwen3.5-4B-Q4_K_M-wllama-split/Qwen3.5-4B-Q4_K_M-00001-of-00002.gguf",
    size: "2.7 GB",
    note: "Two files",
    thinking: true,
  },
  {
    id: "qwen3.5-4b-onnx",
    family: "Qwen3.5",
    params: 4,
    engine: "transformers-js",
    needsGpu: "webgpu",
    source: "onnx-community/Qwen3.5-4B-ONNX",
    dtype: "q4",
    size: "3.1 GB",
    thinking: true,
  },
  {
    id: "bonsai-1.7b-gguf",
    family: "Bonsai (1-bit)",
    params: 1.7,
    engine: "wllama",
    source: "hf:prism-ml/Bonsai-1.7B-gguf/Bonsai-1.7B-Q1_0.gguf",
    size: "250 MB",
    note: "Runs without WebGPU",
    thinking: false,
  },
  {
    id: "bonsai-1.7b-onnx",
    family: "Bonsai (1-bit)",
    params: 1.7,
    engine: "transformers-js",
    source: "onnx-community/Bonsai-1.7B-ONNX",
    dtype: "q1",
    size: "290 MB",
    note: "Runs without WebGPU",
    thinking: false,
  },
  {
    id: "bonsai-4b-gguf",
    family: "Bonsai (1-bit)",
    params: 4,
    engine: "wllama",
    source: "hf:prism-ml/Bonsai-4B-gguf/Bonsai-4B-Q1_0.gguf",
    size: "570 MB",
    note: "Runs without WebGPU",
    thinking: false,
  },
  {
    id: "bonsai-4b-onnx",
    family: "Bonsai (1-bit)",
    params: 4,
    engine: "transformers-js",
    source: "onnx-community/Bonsai-4B-ONNX",
    dtype: "q1",
    size: "660 MB",
    note: "Runs without WebGPU",
    thinking: false,
  },
  {
    id: "bonsai-8b-gguf",
    family: "Bonsai (1-bit)",
    params: 8,
    engine: "wllama",
    source: "hf:prism-ml/Bonsai-8B-gguf/Bonsai-8B-Q1_0.gguf",
    size: "1.2 GB",
    thinking: false,
  },
  {
    id: "bonsai-8b-onnx",
    family: "Bonsai (1-bit)",
    params: 8,
    engine: "transformers-js",
    source: "onnx-community/Bonsai-8B-ONNX",
    dtype: "q1",
    size: "1.3 GB",
    thinking: false,
  },
  {
    id: "minicpm5-1b-gguf",
    family: "MiniCPM5",
    params: 1,
    engine: "wllama",
    source: "hf:openbmb/MiniCPM5-1B-GGUF/MiniCPM5-1B-Q4_K_M.gguf",
    size: "690 MB",
    note: "Runs without WebGPU",
    thinking: true,
  },
  {
    id: "minicpm5-2b-mlc",
    family: "MiniCPM5",
    params: 2,
    engine: "web-llm",
    needsGpu: "webgpu-f16",
    source: "MiniCPM5-2B-q4f16_1-MLC",
    size: "1.4 GB",
    thinking: true,
  },
  {
    id: "minicpm5-2b-gguf",
    family: "MiniCPM5",
    params: 2,
    engine: "wllama",
    source: "hf:openbmb/MiniCPM5-2B-GGUF/MiniCPM5-2B-Q4_K_M.gguf",
    size: "1.6 GB",
    thinking: true,
  },
  {
    id: "lfm3-1.7b-onnx",
    family: "LFM3",
    params: 1.7,
    engine: "transformers-js",
    needsGpu: "webgpu-f16",
    source: "onnx-community/LFM3-1.7B-ONNX",
    dtype: "q4f16",
    size: "1.1 GB",
    thinking: true,
  },
];

function withLabel(entry: ModelEntry): ModelOption {
  return { ...entry, label: `${entry.family} ${entry.params}B` };
}

export const MODELS: readonly ModelOption[] = ENTRIES.map(withLabel);

export const DEFAULT_MODEL_ID = "bonsai-1.7b-gguf";

export function findModel(id: string): ModelOption | undefined {
  return MODELS.find((model) => model.id === id);
}

/** All builds of one model size, in `ENGINES` order. */
export type ModelSize = {
  /** The label, which is unique among sizes. */
  key: string;
  family: string;
  params: number;
  label: string;
  builds: ModelOption[];
};

function groupSizes(): ModelSize[] {
  const sizes = new Map<string, ModelSize>();
  for (const model of MODELS) {
    const size = sizes.get(model.label) ?? {
      key: model.label,
      family: model.family,
      params: model.params,
      label: model.label,
      builds: [],
    };
    size.builds.push(model);
    sizes.set(model.label, size);
  }
  for (const size of sizes.values()) {
    size.builds.sort(
      (a, b) => ENGINES.indexOf(a.engine) - ENGINES.indexOf(b.engine),
    );
  }
  return [...sizes.values()].sort(
    (a, b) =>
      FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) ||
      a.params - b.params,
  );
}

const SIZES = groupSizes();

/** Every size of every family: families in `FAMILIES` order, sizes ascending. */
export function modelSizes(): readonly ModelSize[] {
  return SIZES;
}

/** The size that holds the build with this id. */
export function findSize(id: string): ModelSize | undefined {
  return SIZES.find((size) => size.builds.some((build) => build.id === id));
}

function megabytes(size: string) {
  const [amount = "0", unit] = size.split(" ");
  return Number(amount) * (unit === "GB" ? 1000 : 1);
}

/** The smallest to the largest download of the builds, such as `1.2–2.7 GB`. */
export function downloadRange({
  builds,
}: {
  builds: readonly Pick<ModelOption, "size">[];
}): string {
  const sorted = [...builds].sort(
    (a, b) => megabytes(a.size) - megabytes(b.size),
  );
  const first = sorted[0]?.size ?? "";
  const last = sorted.at(-1)?.size ?? "";
  if (first === last) return first;
  const [amount, unit] = first.split(" ");
  return unit === last.split(" ")[1] ? `${amount}–${last}` : `${first}–${last}`;
}
