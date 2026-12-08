import type { ModelOption } from "@/agent/models/catalog";
import type { Engine, ProgressListener } from "@/agent/models/engines/types";

export async function createWebLLM(
  option: ModelOption,
  report: ProgressListener,
): Promise<Engine> {
  const { webLLM } = await import("@browser-ai/web-llm");
  const worker = new Worker(
    new URL("../workers/web-llm.worker.ts", import.meta.url),
    {
      type: "module",
    },
  );
  let engine: ReturnType<typeof webLLM>;
  try {
    engine = webLLM(option.source, {
      worker,
      initProgressCallback: ({ progress, text }) => report(progress, text),
    });
  } catch (error) {
    worker.terminate();
    throw error;
  }
  return {
    base: engine,
    // The MLC conversation template adds no think prefix: the model writes its own.
    promptOpensThink: false,
    // WebLLM acts only on `false`, which starts the reply with an empty think
    // block. `true` changes nothing: the model then decides by itself.
    providerOptions: (thinking) => ({
      "web-llm": { extra_body: { enable_thinking: thinking } },
    }),
    load: async () => {
      await engine.createSessionWithProgress();
    },
    stop: () => {
      worker.terminate();
      return Promise.resolve();
    },
  };
}
