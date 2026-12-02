import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: { provider: "v8", reporter: ["json-summary", "text-summary"], reportsDirectory: "coverage", include: ["src/**/*.ts"] },
  },
});
