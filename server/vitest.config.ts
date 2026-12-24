import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Each test file gets its own in-memory Postgres (PGlite), so files can run in parallel.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
