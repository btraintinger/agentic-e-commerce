import nextEnv from "@next/env";
import { configDefaults, defineConfig } from "vitest/config";

// Load `.env` the way the app, `drizzle.config.ts` and the scripts do.
// Variables that are already exported win.
nextEnv.loadEnvConfig(process.cwd());

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "default",
          exclude: [
            ...configDefaults.exclude,
            "test/integration/**",
            "test/e2e/**",
          ],
        },
      },
      {
        // Read the database that TEST_DATABASE_URL names, which `pnpm db:migrate`,
        // `db:seed` and `db:embed` prepared. Skipped when it is unset.
        extends: true,
        test: {
          name: "integration",
          include: ["test/integration/**/*.test.ts"],
          globalSetup: "./test/support/prepared-database.global.ts",
          setupFiles: "./test/support/prepared-database.setup.ts",
          // The semantic search tests embed queries with the real model, which
          // a cold cache downloads (about 118 MB).
          testTimeout: 120_000,
          hookTimeout: 900_000,
        },
      },
    ],
  },
});
