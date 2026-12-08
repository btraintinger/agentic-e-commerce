import type { ModelOption } from "@/agent/models/catalog";
import type { Engine, ProgressListener } from "@/agent/models/engines/types";

const CONTEXT_TOKENS = 8192;

export async function createWllama(
  option: ModelOption,
  report: ProgressListener,
): Promise<Engine> {
  const { wllama } = await import("@browser-ai/wllama");
  const engine = wllama(option.source, {
    loadParams: { n_ctx: CONTEXT_TOKENS },
  });
  const text = `Downloading ${option.label}`;
  return {
    base: engine,
    // The chat templates of the thinking models end the prompt with `<think>`,
    // but llama.cpp (with the `none` reasoning format that @browser-ai/wllama
    // sets) hands that tag back in front of the output, so the reply carries
    // its own `<think>…</think>` block.
    promptOpensThink: false,
    // Becomes `enable_thinking` in the chat template.
    providerOptions: (thinking) => ({ wllama: { enableThinking: thinking } }),
    load: async () => {
      report(0, text);
      await engine.createSessionWithProgress((progress) =>
        report(progress, text),
      );
    },
    // `unload` waits for a load in progress, and wllama cannot cancel a
    // download. Waiting here would stall the next model behind the whole
    // download of this one, so the unload finishes in the background.
    stop: () => {
      engine.unload().catch(() => undefined);
      return Promise.resolve();
    },
  };
}
