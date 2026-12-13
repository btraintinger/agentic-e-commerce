// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { browserSupport } from "@/agent/models/support";
import { useSupport } from "@/components/chat/hooks/use-support";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("detects once, returns nothing until then, and shares the result", async () => {
  const requestAdapter = vi.fn(() =>
    Promise.resolve({ features: new Set(["shader-f16"]) }),
  );
  vi.stubGlobal("navigator", { gpu: { requestAdapter } });

  const first = renderHook(() => useSupport());
  expect(first.result.current).toBeUndefined();
  await waitFor(() =>
    expect(first.result.current).toMatchObject({
      webgpu: true,
      shaderF16: true,
    }),
  );

  const second = renderHook(() => useSupport());
  await waitFor(() => expect(second.result.current).toBeDefined());
  await browserSupport();
  expect(requestAdapter).toHaveBeenCalledTimes(1);
});
