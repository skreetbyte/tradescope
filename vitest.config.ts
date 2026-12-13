import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "packages/*/test/**/*.test.ts",
      "apps/api/test/**/*.test.ts",
      "apps/mobile/test/**/*.test.ts",
    ],
    testTimeout: 10_000,
  },
});
