import {
  DEFAULT_MODEL_ID,
  FALLBACK_MODEL_ID,
  findModel,
  type Engine,
  type ModelOption,
  type ModelSize,
} from "@/agent/models/catalog";

// Detection

/** What this browser can run, as found by `detectSupport`. */
export type Support = {
  /** `navigator.gpu` hands out an adapter, not just exists. */
  webgpu: boolean;
  /** That adapter offers `shader-f16`, which models computing in 16-bit floats need. */
  shaderF16: boolean;
  /** WebAssembly runs, which the CPU engines need. */
  wasm: boolean;
};

type GpuAdapter = { features: { has: (feature: string) => boolean } };
type Gpu = {
  requestAdapter: (options?: {
    powerPreference?: string;
  }) => Promise<GpuAdapter | null>;
};

async function detectGpu(): Promise<Pick<Support, "webgpu" | "shaderF16">> {
  const none = { webgpu: false, shaderF16: false };
  try {
    if (
      typeof navigator === "undefined" ||
      globalThis.isSecureContext === false
    )
      return none;
    const gpu = (navigator as { gpu?: Gpu }).gpu;
    // The engines ask for this adapter too, so the answer is about the same GPU.
    const adapter = await gpu?.requestAdapter({
      powerPreference: "high-performance",
    });
    if (!adapter) return none;
    return { webgpu: true, shaderF16: adapter.features.has("shader-f16") };
  } catch {
    return none;
  }
}

/** Probes the browser. Never rejects; whatever cannot be confirmed counts as unsupported. */
export async function detectSupport(): Promise<Support> {
  return { ...(await detectGpu()), wasm: typeof WebAssembly !== "undefined" };
}

let detection: Promise<Support> | undefined;

/** `detectSupport`, run once per page. */
export function browserSupport(): Promise<Support> {
  detection ??= detectSupport();
  return detection;
}

// Requirements: each returns why the model cannot run here, or undefined.

type Requirement = (model: ModelOption, support: Support) => string | undefined;

type GpuNeed = NonNullable<ModelOption["needsGpu"]>;

function gpuReason(need: GpuNeed | undefined, support: Support) {
  if (!need) return undefined;
  if (!support.webgpu) return "Needs WebGPU and a usable GPU";
  if (need === "webgpu-f16" && !support.shaderF16)
    return "Needs WebGPU with 16-bit float support";
  return undefined;
}

const wasmRequirement: Requirement = (_model, support) =>
  support.wasm ? undefined : "Needs WebAssembly";

const REQUIREMENTS: Record<Engine, Requirement> = {
  "web-llm": (model, support) => gpuReason(model.needsGpu, support),
  // On the GPU when the model needs one, else when an adapter exists, else on WebAssembly.
  "transformers-js": (model, support) =>
    gpuReason(model.needsGpu, support) ?? wasmRequirement(model, support),
  wllama: wasmRequirement,
};

export function unsupportedReason(
  model: ModelOption,
  support: Support,
): string | undefined {
  return REQUIREMENTS[model.engine](model, support);
}

export function isSupported(model: ModelOption, support: Support): boolean {
  return unsupportedReason(model, support) === undefined;
}

/** Whether some build of the size runs here. */
export function sizeSupported(size: ModelSize, support: Support): boolean {
  return size.builds.some((build) => isSupported(build, support));
}

/**
 * Why no build of the size runs here; undefined when one does. The reason is
 * that of the build with the fewest requirements, one that needs no GPU, because
 * that is what the browser has to fix to run the size at all.
 */
export function sizeUnsupportedReason(
  size: ModelSize,
  support: Support,
): string | undefined {
  if (sizeSupported(size, support)) return undefined;
  const closest =
    size.builds.find((build) => !build.needsGpu) ?? size.builds[0];
  return closest && unsupportedReason(closest, support);
}

/** The build to run for a size: the current engine if it works here, else the first that does. */
export function pickBuild(
  size: ModelSize,
  currentEngine: Engine,
  support: Support,
): ModelOption {
  const supported = size.builds.filter((build) => isSupported(build, support));
  return (
    supported.find((build) => build.engine === currentEngine) ??
    supported[0] ??
    size.builds[0]
  );
}

/** Where Transformers.js runs the model: the GPU whenever there is one, WebAssembly otherwise. */
export function transformersDevice(
  model: ModelOption,
  support: Support,
): "webgpu" | "wasm" {
  return model.needsGpu || support.webgpu ? "webgpu" : "wasm";
}

// Initial model

/** The model to start with: the saved choice if it can start here, else a default that runs. */
export function initialModelId(
  saved: string | null | undefined,
  support: Support,
): string {
  const savedModel = saved ? findModel(saved) : undefined;
  if (savedModel && isSupported(savedModel, support)) return savedModel.id;
  const preferred = findModel(DEFAULT_MODEL_ID);
  return preferred && isSupported(preferred, support)
    ? preferred.id
    : FALLBACK_MODEL_ID;
}
