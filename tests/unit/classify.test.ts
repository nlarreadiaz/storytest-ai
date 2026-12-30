import { describe, expect, it } from "vitest";
import { classifyFailure, classifyResults } from "../../src/agent/classify.js";

describe("classifyFailure", () => {
  it("a test that does not compile is a test error", () => {
    expect(classifyFailure("SyntaxError: Unexpected token (3:12)")).toBe("test-error");
  });

  it("an action that cannot find its element is a test error", () => {
    const err = "locator.click: Timeout 30000ms exceeded.\nCall log:\n  - waiting for locator('#missing')";
    expect(classifyFailure(err)).toBe("test-error");
  });

  it("an ambiguous selector (strict mode) is a test error", () => {
    expect(classifyFailure("Error: strict mode violation: getByRole('button') resolved to 3 elements")).toBe(
      "test-error",
    );
  });

  it("a failed assertion is an app bug", () => {
    const err = 'Error: expect(locator).toHaveText(expected) failed\nExpected: "Productos"\nReceived: "Products"';
    expect(classifyFailure(err)).toBe("app-bug");
  });

  it("without an error message it is treated as a test error", () => {
    expect(classifyFailure(undefined)).toBe("test-error");
  });
});

describe("classifyResults", () => {
  it("only classifies the tests that did not pass", () => {
    const out = classifyResults([
      { title: "a", status: "passed", durationMs: 1 },
      { title: "b", status: "failed", durationMs: 1, error: "expect(x).toBeVisible() failed" },
    ]);
    expect(out[0].failureKind).toBeUndefined();
    expect(out[1].failureKind).toBe("app-bug");
  });
});
