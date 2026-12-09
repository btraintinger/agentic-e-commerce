import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";

type StreamPart =
  Awaited<
    ReturnType<MockLanguageModelV4["doStream"]>
  >["stream"] extends ReadableStream<infer PART>
    ? PART
    : never;

export function mockTextModel(deltas: string[]) {
  const usage = { inputTokens: 1, outputTokens: deltas.length };
  const chunks: StreamPart[] = [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "text-1" },
    ...deltas.map((delta) => ({
      type: "text-delta" as const,
      id: "text-1",
      delta,
    })),
    { type: "text-end", id: "text-1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: {
          total: usage.inputTokens,
          noCache: usage.inputTokens,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: {
          total: usage.outputTokens,
          text: usage.outputTokens,
          reasoning: undefined,
        },
      },
    },
  ];
  return new MockLanguageModelV4({
    doStream: () =>
      Promise.resolve({ stream: convertArrayToReadableStream(chunks) }),
    doGenerate: () =>
      Promise.resolve({
        content: [{ type: "text" as const, text: deltas.join("") }],
        finishReason: { unified: "stop" as const, raw: "stop" },
        usage: {
          inputTokens: {
            total: usage.inputTokens,
            noCache: usage.inputTokens,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: {
            total: usage.outputTokens,
            text: usage.outputTokens,
            reasoning: undefined,
          },
        },
        warnings: [],
      }),
  });
}

export function mockToolCallModel(toolName: string, input: unknown) {
  const usage = {
    inputTokens: {
      total: 1,
      noCache: 1,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  };
  let call = 0;
  return new MockLanguageModelV4({
    doStream: () => {
      call += 1;
      const chunks: StreamPart[] =
        call === 1
          ? [
              { type: "stream-start", warnings: [] },
              {
                type: "tool-call",
                toolCallId: "call-1",
                toolName,
                input: JSON.stringify(input),
              },
              {
                type: "finish",
                finishReason: { unified: "tool-calls", raw: "tool_calls" },
                usage,
              },
            ]
          : [
              { type: "stream-start", warnings: [] },
              { type: "text-start", id: "text-1" },
              { type: "text-delta", id: "text-1", delta: "Done" },
              { type: "text-end", id: "text-1" },
              {
                type: "finish",
                finishReason: { unified: "stop", raw: "stop" },
                usage,
              },
            ];
      return Promise.resolve({ stream: convertArrayToReadableStream(chunks) });
    },
  });
}
