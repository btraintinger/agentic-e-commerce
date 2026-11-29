import type { FeatureExtractionPipeline } from "@huggingface/transformers";
import { embeddingProfile } from "./embedding-profile";

let extractor: Promise<FeatureExtractionPipeline> | undefined;

function getExtractor() {
  return (extractor ??= import("@huggingface/transformers")
    .then(({ pipeline }) =>
      pipeline("feature-extraction", embeddingProfile.repository, {
        revision: embeddingProfile.revision,
        dtype: embeddingProfile.dtype,
      }),
    )
    .catch((error: unknown) => {
      extractor = undefined;
      throw error;
    }));
}

export async function embedCatalogText(
  kind: "query" | "passage",
  text: string,
) {
  const extract = await getExtractor();
  const embedding = await extract(`${kind}: ${text.trim()}`, {
    pooling: "mean",
    normalize: true,
  });
  const data: unknown = embedding.data;
  if (
    !(data instanceof Float32Array) ||
    data.length !== embeddingProfile.dimensions
  )
    throw new Error("Unexpected output from the catalog embedding model");
  return Array.from(data);
}

export interface ProductPassageSource {
  name: string;
  description: string;
  brand: string | null;
  category: string;
  tags: readonly string[];
  attributes: Readonly<Record<string, string | number | boolean>>;
}

// The one place that decides which catalog fields are embedded as a product.
export function productPassage(product: ProductPassageSource) {
  return [
    product.name,
    product.description,
    product.brand,
    product.category,
    product.tags.join(", "),
    ...Object.entries(product.attributes).map(
      ([name, value]) => `${name}: ${value}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");
}
