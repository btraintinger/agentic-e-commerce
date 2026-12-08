import type { ModelOption } from "@/agent/models/catalog";
import type { Engine, ProgressListener } from "@/agent/models/engines/types";
import { browserSupport, transformersDevice } from "@/agent/models/support";

export async function createTransformersJS(
  option: ModelOption,
  report: ProgressListener,
): Promise<Engine> {
  const { transformersJS } = await import("@browser-ai/transformers-js");
  const device = transformersDevice(option, await browserSupport());
  const worker = new Worker(
    new URL("../workers/transformers-js.worker.ts", import.meta.url),
    { type: "module" },
  );
  let engine: ReturnType<typeof transformersJS>;
  try {
    engine = transformersJS(option.source, {
      device,
      dtype: option.dtype as "q4",
      worker,
    });
  } catch (error) {
    worker.terminate();
    throw error;
  }
  const text = `Downloading ${option.label}`;
  return {
    base: engine,
    // The chat templates of the thinking models end the prompt with `<think>`.
    promptOpensThink: true,
    // Becomes `enable_thinking` in the chat template and, unless the call sets
    // a limit, raises the default token limit from 4096 to 8192.
    providerOptions: (thinking) => ({
      "transformers-js": { enableThinking: thinking },
    }),
    load: async () => {
      report(0, text);
      await engine.createSessionWithProgress((progress) =>
        report(progress, text),
      );
    },
    stop: () => {
      worker.terminate();
      return Promise.resolve();
    },
  };
}
