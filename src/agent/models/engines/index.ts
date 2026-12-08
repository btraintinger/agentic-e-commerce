import type { ModelOption } from "@/agent/models/catalog";
import type { Engine, ProgressListener } from "@/agent/models/engines/types";
import { createTransformersJS } from "@/agent/models/engines/transformers-js";
import { createWebLLM } from "@/agent/models/engines/web-llm";
import { createWllama } from "@/agent/models/engines/wllama";

export function createEngine(
  option: ModelOption,
  report: ProgressListener,
): Promise<Engine> {
  switch (option.engine) {
    case "web-llm":
      return createWebLLM(option, report);
    case "wllama":
      return createWllama(option, report);
    case "transformers-js":
      return createTransformersJS(option, report);
  }
}
