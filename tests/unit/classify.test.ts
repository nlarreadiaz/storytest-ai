import { describe, expect, it } from "vitest";
import { classifyFailure, classifyResults } from "../../src/agent/classify.js";

describe("classifyFailure", () => {
  it("un test que no compila es error del test", () => {
    expect(classifyFailure("SyntaxError: Unexpected token (3:12)")).toBe("test-error");
  });

  it("una acción que no encuentra su elemento es error del test", () => {
    const err = "locator.click: Timeout 30000ms exceeded.\nCall log:\n  - waiting for locator('#no-existe')";
    expect(classifyFailure(err)).toBe("test-error");
  });

  it("un selector ambiguo (strict mode) es error del test", () => {
    expect(classifyFailure("Error: strict mode violation: getByRole('button') resolved to 3 elements")).toBe(
      "test-error",
    );
  });

  it("una comprobación que no se cumple es bug de la app", () => {
    const err = 'Error: expect(locator).toHaveText(expected) failed\nExpected: "Productos"\nReceived: "Products"';
    expect(classifyFailure(err)).toBe("app-bug");
  });

  it("sin mensaje de error se trata como error del test", () => {
    expect(classifyFailure(undefined)).toBe("test-error");
  });
});

describe("classifyResults", () => {
  it("solo clasifica los que no pasaron", () => {
    const out = classifyResults([
      { title: "a", status: "passed", durationMs: 1 },
      { title: "b", status: "failed", durationMs: 1, error: "expect(x).toBeVisible() failed" },
    ]);
    expect(out[0].failureKind).toBeUndefined();
    expect(out[1].failureKind).toBe("app-bug");
  });
});
