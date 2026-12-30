import { defineConfig } from "vitest/config";

// Vitest only runs the unit tests. The .spec.ts files belong to Playwright
// (examples/specs and the ones Claude writes in runs/) and must not run here.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
