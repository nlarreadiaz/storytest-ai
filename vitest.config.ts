import { defineConfig } from "vitest/config";

// Vitest solo ejecuta los tests unitarios. Los .spec.ts son de Playwright
// (examples/specs y los que genera Claude en runs/) y no deben pasar por aquí.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
