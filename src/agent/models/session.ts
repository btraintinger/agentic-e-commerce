import {
  extractReasoningMiddleware,
  wrapLanguageModel,
  type LanguageModel,
  type LanguageModelMiddleware,
} from "ai";
import { DEFAULT_THINKING } from "@/agent/models/preference";
import { findModel, type ModelOption } from "@/agent/models/catalog";
import { createEngine } from "@/agent/models/engines";
import type { Engine, ProgressListener } from "@/agent/models/engines/types";

type Session = {
  id: string;
  model: LanguageModel;
  listeners: Set<ProgressListener>;
  last?: { progress: number; text: string };
  loading?: Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

let thinking = DEFAULT_THINKING;

/** Whether the next request asks the model to think; a model that cannot think never is. */
export function setThinking(on: boolean): void {
  thinking = on;
}

const reasoning = extractReasoningMiddleware({ tagName: "think" });
// For a prompt that already opened the think block: the output starts inside it.
const reasoningFromStart = extractReasoningMiddleware({
  tagName: "think",
  startWithReasoning: true,
});

/**
 * Applies the thinking switch to every request, and splits the think block off
 * into reasoning parts. When the engine's prompt ends with the opening tag, the
 * model's output starts inside the block and only `</think>` streams, so that
 * request is read with `startWithReasoning`. The extractor is chosen per
 * request, not per model, which keeps the model object stable. A model that
 * writes its own `<think>` after the prompt's one, or never closes the block,
 * is not handled.
 */
function thinkingMiddleware(
  option: ModelOption,
  engine: Engine,
): LanguageModelMiddleware {
  const startsInside = new WeakSet<object>();
  const extractor = (params: object) =>
    startsInside.has(params) ? reasoningFromStart : reasoning;
  return {
    specificationVersion: "v4",
    transformParams: ({ params }) => {
      const thinks = thinking && option.thinking;
      const next = {
        ...params,
        providerOptions: {
          ...params.providerOptions,
          ...engine.providerOptions(thinks),
        },
      };
      if (thinks && engine.promptOpensThink) startsInside.add(next);
      return Promise.resolve(next);
    },
    wrapGenerate: (options) =>
      extractor(options.params).wrapGenerate?.(options) ?? options.doGenerate(),
    wrapStream: (options) =>
      extractor(options.params).wrapStream?.(options) ?? options.doStream(),
  };
}

async function createSession(option: ModelOption): Promise<Session> {
  const listeners = new Set<ProgressListener>();
  const progress: { last?: Session["last"] } = {};
  const engine = await createEngine(option, (fraction, text) => {
    progress.last = { progress: fraction, text };
    for (const listener of listeners) listener(fraction, text);
  });
  return {
    id: option.id,
    model: wrapLanguageModel({
      model: engine.base,
      middleware: [thinkingMiddleware(option, engine)],
    }),
    listeners,
    get last() {
      return progress.last;
    },
    start: engine.load,
    stop: engine.stop,
  };
}

// Only one model lives in memory. Switching waits for the previous switch,
// frees the old model, and only then creates the next one.
let active: Session | undefined;
let queue: Promise<unknown> = Promise.resolve();
let requested: string | undefined;

async function acquire(id: string): Promise<Session> {
  const option = findModel(id);
  if (!option) throw new Error(`Unknown model: ${id}`);
  if (active && active.id !== id) {
    const previous = active;
    active = undefined;
    await previous.stop().catch(() => undefined);
  }
  active ??= await createSession(option);
  return active;
}

/**
 * Switches to the model, fetches its weights and loads them. Returns the
 * model once it is ready. Progress is 0 to 1. Opening the model that is
 * already active joins its load instead of starting another. A model that
 * another call replaced while this one waited is not downloaded, and the call
 * rejects.
 */
export async function openModel(
  id: string,
  onProgress: ProgressListener,
): Promise<LanguageModel> {
  requested = id;
  const turn = queue.then(() => acquire(id));
  queue = turn.catch(() => undefined);
  const session = await turn;
  if (requested !== id) throw new Error(`Superseded by ${requested}`);

  session.listeners.add(onProgress);
  if (session.last) onProgress(session.last.progress, session.last.text);
  try {
    session.loading ??= session.start().catch((error: unknown) => {
      session.loading = undefined;
      throw error;
    });
    await session.loading;
  } finally {
    session.listeners.delete(onProgress);
  }
  return session.model;
}

/** Starts loading without waiting for the UI; the chat joins the same load. */
export function preloadModel(id: string): void {
  openModel(id, () => {}).catch(() => {});
}
