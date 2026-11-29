import { afterAll, vi } from "vitest";

// Points the app's database access at the prepared database.
if (process.env.TEST_DATABASE_URL) {
  vi.stubEnv("DATABASE_URL", process.env.TEST_DATABASE_URL);
  vi.stubEnv("VERCEL", "0");

  afterAll(() => {
    vi.unstubAllEnvs();
  });
}
