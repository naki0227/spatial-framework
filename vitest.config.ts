import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/**/*.test.ts",
      "adapters/**/*.test.ts",
      "examples/**/*.test.ts",
      "scripts/**/*.test.mjs",
    ],
  },
});
