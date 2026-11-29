import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { client } from "../support/trpc-client";

vi.mock("server-only", () => ({}));

const api = client();

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("VERCEL", "0");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("rejects a minimum price above the maximum without needing a database connection", async () => {
  await expect(
    api.products.list.query({ minPrice: 200, maxPrice: 100 }),
  ).rejects.toMatchObject({
    data: {
      code: "BAD_REQUEST",
      httpStatus: 400,
      zodError: {
        fieldErrors: { maxPrice: ["maxPrice must not be below minPrice"] },
      },
    },
  });
});
