import { webLLM } from "@browser-ai/web-llm";
import { prebuiltAppConfig, type InitProgressReport } from "@mlc-ai/web-llm";

export const modelId = "Qwen3-0.6B-q4f16_1-MLC";

// Smaller GPU work per step: the prompt is processed in short chunks, so a
// weak GPU does not hit the time limit of the driver, and the KV cache is
// smaller. Our prompts stay far below 2048 tokens.
const appConfig = {
  ...prebuiltAppConfig,
  model_list: prebuiltAppConfig.model_list.map((record) =>
    record.model_id === modelId
      ? {
          ...record,
          overrides: {
            ...record.overrides,
            context_window_size: 2048,
            prefill_chunk_size: 256,
          },
        }
      : record,
  ),
};

type Inner = ReturnType<typeof webLLM>;

/** WebGPU lost the device; the engine is disposed and must be created again. */
export const isModelLost = (error: unknown) =>
  error instanceof Error &&
  /device (was )?lost|already been disposed/i.test(error.message);

/**
 * The WebLLM model, which loads itself again when the GPU loses the device and
 * then retries the call once.
 */
export function createChatModel(
  onProgress: (report: InitProgressReport) => void,
  onLost: () => void,
) {
  const create = () =>
    webLLM(modelId, { appConfig, initProgressCallback: onProgress });
  let inner = create();

  async function run<T>(call: (model: Inner) => Promise<T>): Promise<T> {
    const model = inner;
    try {
      return await call(model);
    } catch (error) {
      if (!isModelLost(error)) throw error;
      onLost();
      // Another call may already have replaced the lost model.
      if (inner === model) inner = create();
      return call(inner);
    }
  }

  const model: Inner = Object.create(inner) as Inner;
  return Object.assign(model, {
    doGenerate: (options: Parameters<Inner["doGenerate"]>[0]) =>
      run((current) => current.doGenerate(options)),
    doStream: (options: Parameters<Inner["doStream"]>[0]) =>
      run((current) => current.doStream(options)),
  });
}
