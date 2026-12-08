import { TransformersJSWorkerHandler } from "@browser-ai/transformers-js";

const handler = new TransformersJSWorkerHandler();

self.onmessage = (event: Parameters<typeof handler.onmessage>[0]) => {
  handler.onmessage(event);
};
