const repository = "Xenova/multilingual-e5-small";
const revision = "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
const dtype = "q8";

export const embeddingProfile = {
  repository,
  revision,
  dtype,
  dimensions: 384,
  id: `${repository}@${revision}:${dtype}`,
} as const;
