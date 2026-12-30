import { describe, expect, it } from "vitest";
import { extractCodeBlock } from "../../src/agent/generator.js";
import { chooseLocator, snapshotToPrompt } from "../../src/agent/explorer.js";
import { estimateCostUsd, renderMarkdownReport } from "../../src/report/report.js";
import { loadConfig, loadRunnerConfig } from "../../src/config.js";
import { parsePlaywrightJson, stripAnsi } from "../../src/runner/runner.js";

describe("chooseLocator", () => {
  it("prefers data-test over everything else", () => {
    expect(chooseLocator({ dataTest: "login", id: "btn", role: "button", name: "Login" })).toBe(
      '[data-test="login"]',
    );
  });

  it("uses the id when there is no data-test", () => {
    expect(chooseLocator({ dataTest: null, id: "username", role: "input:text", name: "Username" })).toBe(
      "#username",
    );
  });

  it("uses getByRole for a named button", () => {
    expect(chooseLocator({ dataTest: null, id: null, role: "button", name: "Login" })).toBe(
      "getByRole('button', { name: 'Login' })",
    );
  });

  it("uses getByPlaceholder for password fields (no ARIA role)", () => {
    expect(chooseLocator({ dataTest: null, id: null, role: "input:password", name: "Password" })).toBe(
      "getByPlaceholder('Password')",
    );
  });

  it("escapes quotes in names", () => {
    expect(chooseLocator({ dataTest: null, id: null, role: "button", name: "Don't save" })).toBe(
      "getByRole('button', { name: 'Don\\'t save' })",
    );
  });

  it("falls back to the tag when nothing else is available", () => {
    expect(chooseLocator({ dataTest: null, id: null, role: "a", name: "" })).toBe("a");
  });
});

describe("extractCodeBlock", () => {
  it("extracts the code from a ```ts block", () => {
    expect(extractCodeBlock("Here you go:\n```ts\nconst a = 1;\n```\nGood luck")).toBe("const a = 1;");
  });

  it("throws when there is no code block", () => {
    expect(() => extractCodeBlock("no code")).toThrow();
  });
});

describe("snapshotToPrompt", () => {
  it("lists the numbered elements", () => {
    const out = snapshotToPrompt({
      url: "https://www.saucedemo.com",
      title: "Swag Labs",
      elements: [{ role: "button", name: "Login", locator: '[data-test="login-button"]' }],
    });
    expect(out).toContain('1. [button] "Login"');
    expect(out).toContain("Title: Swag Labs");
  });
});

describe("renderMarkdownReport", () => {
  const base = {
    runId: "r1",
    startedAt: "2026-12-10T10:00:00Z",
    input: { url: "https://example.com", story: "As a user..." },
    results: [
      { title: "login ok", status: "passed" as const, durationMs: 120 },
      { title: "login ko", status: "failed" as const, durationMs: 300, error: "Timeout" },
    ],
  };

  it("summarizes passed and failed tests in English by default", () => {
    const md = renderMarkdownReport(base);
    expect(md).toContain("1/2 tests passed");
    expect(md).toContain("## Failures");
  });

  it("renders in Spanish with lang = es", () => {
    const md = renderMarkdownReport({ ...base, lang: "es" });
    expect(md).toContain("1/2 tests pasados");
    expect(md).toContain("## Fallos");
  });
});

describe("loadConfig", () => {
  it("fails when the API key is missing", () => {
    expect(() => loadConfig({})).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("applies defaults (English, 2 fixes, quiet)", () => {
    const c = loadConfig({ ANTHROPIC_API_KEY: "x" });
    expect(c.timeoutMs).toBe(30000);
    expect(c.runsDir).toBe("runs");
    expect(c.maxFixes).toBe(2);
    expect(c.lang).toBe("en");
    expect(c.verbose).toBe(false);
  });

  it("reads STORYTEST_LANG and rejects unknown languages", () => {
    expect(loadRunnerConfig({ STORYTEST_LANG: "es" }).lang).toBe("es");
    expect(() => loadRunnerConfig({ STORYTEST_LANG: "fr" })).toThrow(/STORYTEST_LANG/);
  });
});

describe("parsePlaywrightJson", () => {
  it("walks nested suites and maps status, duration, error and screenshot", () => {
    const results = parsePlaywrightJson({
      suites: [
        {
          specs: [{ title: "login ok", tests: [{ results: [{ status: "passed", duration: 120 }] }] }],
          suites: [
            {
              specs: [
                {
                  title: "login ko",
                  tests: [
                    {
                      results: [
                        {
                          status: "failed",
                          duration: 300,
                          error: { message: "\u001b[31mTimeout\u001b[39m" },
                          attachments: [{ name: "screenshot", path: "/tmp/shot.png" }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(results).toEqual([
      { title: "login ok", status: "passed", durationMs: 120, error: undefined, screenshotPath: undefined },
      { title: "login ko", status: "failed", durationMs: 300, error: "Timeout", screenshotPath: "/tmp/shot.png" },
    ]);
  });

  it("turns a global error (test does not compile) into a failure", () => {
    const results = parsePlaywrightJson({ suites: [], errors: [{ message: "SyntaxError" }] });
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe("failed");
    expect(results[0].error).toContain("SyntaxError");
  });
});

describe("stripAnsi", () => {
  it("removes color codes", () => {
    expect(stripAnsi("\u001b[32mok\u001b[39m")).toBe("ok");
  });
});

describe("estimateCostUsd", () => {
  it("uses Sonnet 5.5 prices", () => {
    // 1,000 input tokens ($0.002) + 1,000 output tokens ($0.01)
    expect(estimateCostUsd({ inputTokens: 1000, outputTokens: 1000 })).toBeCloseTo(0.012);
  });
});
