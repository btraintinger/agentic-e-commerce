import { beforeEach, describe, expect, it, vi } from "vitest";
import { embeddingProfile } from "@/catalog/embedding-profile";

const extract = vi.hoisted(() => vi.fn());

vi.mock("@huggingface/transformers", () => ({
  pipeline: () => Promise.resolve(extract),
}));

const { embedCatalogText } = await import("@/catalog/embed-text");

describe("embedCatalogText", () => {
  beforeEach(() => {
    extract.mockReset();
    extract.mockResolvedValue({
      data: new Float32Array(embeddingProfile.dimensions),
    });
  });

  it("prefixes the text with its kind", async () => {
    await embedCatalogText("passage", "Rain Jacket");
    expect(extract).toHaveBeenCalledWith("passage: Rain Jacket", {
      pooling: "mean",
      normalize: true,
    });
  });

  it("trims surrounding whitespace but keeps inner whitespace", async () => {
    await embedCatalogText("query", "  \n laptop  for   uni \t ");
    expect(extract.mock.calls[0][0]).toBe("query: laptop  for   uni");
  });

  it("rejects an unexpected model output", async () => {
    extract.mockResolvedValue({ data: new Float32Array(3) });
    await expect(embedCatalogText("query", "laptop")).rejects.toThrow(
      "Unexpected output",
    );
  });
});
