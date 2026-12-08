import type { defaultSettingsMiddleware, wrapLanguageModel } from "ai";

export type ProgressListener = (progress: number, text: string) => void;

export type ProviderOptions = NonNullable<
  Parameters<typeof defaultSettingsMiddleware>[0]["settings"]["providerOptions"]
>;

/** What an engine hands back once it has created its model. */
export type Engine = {
  base: Parameters<typeof wrapLanguageModel>[0]["model"];
  /** The provider options that ask the model to think or not, for each request. */
  providerOptions: (thinking: boolean) => ProviderOptions;
  /**
   * With thinking on, the engine's prompt ends with the opening `<think>` tag,
   * so the model's output starts inside the block. False when the model opens
   * the block itself, or the engine hands the opening tag back in the output.
   */
  promptOpensThink: boolean;
  load: () => Promise<void>;
  stop: () => Promise<void>;
};
