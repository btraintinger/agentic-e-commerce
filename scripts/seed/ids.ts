import { v5 as uuidV5 } from "uuid";

export const seedNumber = 202627;
const namespace = "2a9674f3-c9b7-4a89-b8d4-cf68a092e90f";

// Stable UUID derived from a readable key, so reseeding never changes IDs.
export function id(key: string) {
  return uuidV5(key, namespace);
}

// Deterministic "random" whole number between min and max (both included).
export function integer(key: string, min: number, max: number) {
  const seed = Number.parseInt(id(`${seedNumber}:${key}`).slice(0, 8), 16);
  return min + (seed % (max - min + 1));
}
