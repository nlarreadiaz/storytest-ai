import { describe, expect, it } from "vitest";
import { extractCodeBlock } from "../../src/agent/generator.js";
import { chooseLocator, snapshotToPrompt } from "../../src/agent/explorer.js";
import { renderMarkdownReport } from "../../src/report/report.js";
import { loadConfig } from "../../src/config.js";



describe("chooseLocator", () => {
  it("prioriza data-test sobre todo lo demás", () => {
    expect(
      chooseLocator({ dataTest: "login", id: "btn", role: "button", name: "Login" }),
    ).toBe('[data-test="login"]');
  });

  it("usa el id si no hay data-test", () => {
    // TODO: escríbelo tú
  });

  it("usa getByRole para un botón con nombre", () => {
    // TODO: escríbelo tú
  });

  it("usa getByPlaceholder para password (no tiene rol ARIA)", () => {
    // TODO: escríbelo tú
  });
});
describe("extractCodeBlock", () => {
  it("extrae el código de un bloque ```ts", () => {
    const text = "Aquí tienes:\n```ts\nconst a = 1;\n```\nSuerte";
    expect(extractCodeBlock(text)).toBe("const a = 1;");
  });

  it("lanza error si no hay bloque de código", () => {
    expect(() => extractCodeBlock("sin código")).toThrow();
  });
});

describe("snapshotToPrompt", () => {
  it("lista los elementos numerados", () => {
    const out = snapshotToPrompt({
      url: "https://www.saucedemo.com",
      title: "Swag Labs",
      elements: [{ role: "button", name: "Login", locator: "getByTestId('login-button')" }],
    });
    expect(out).toContain("1. [button] \"Login\"");
    expect(out).toContain("Swag Labs");
  });
});

describe("renderMarkdownReport", () => {
  it("resume tests pasados y fallidos", () => {
    const md = renderMarkdownReport({
      runId: "r1",
      startedAt: "2026-12-10T10:00:00Z",
      input: { url: "https://example.com", story: "Como usuario..." },
      results: [
        { title: "login ok", status: "passed", durationMs: 120 },
        { title: "login ko", status: "failed", durationMs: 300, error: "Timeout" },
      ],
    });
    expect(md).toContain("1/2 tests pasados");
    expect(md).toContain("## Fallos");
  });
});

describe("loadConfig", () => {
  it("falla si falta la API key", () => {
    expect(() => loadConfig({})).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("aplica valores por defecto", () => {
    const c = loadConfig({ ANTHROPIC_API_KEY: "x" });
    expect(c.timeoutMs).toBe(30000);
    expect(c.runsDir).toBe("runs");
  });
});

import { parsePlaywrightJson, stripAnsi } from "../../src/runner/runner.js";
import { estimateCostUsd } from "../../src/report/report.js";

describe("parsePlaywrightJson", () => {
  it("recorre suites anidadas y mapea estado, duración, error y captura", () => {
    const results = parsePlaywrightJson({
      suites: [
        {
          specs: [
            { title: "login ok", tests: [{ results: [{ status: "passed", duration: 120 }] }] },
          ],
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

  it("convierte un error global (test que no compila) en un fallo", () => {
    const results = parsePlaywrightJson({ suites: [], errors: [{ message: "SyntaxError" }] });
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe("failed");
    expect(results[0].error).toContain("SyntaxError");
  });
});

describe("stripAnsi", () => {
  it("quita los códigos de color", () => {
    expect(stripAnsi("\u001b[32mok\u001b[39m")).toBe("ok");
  });
});

describe("estimateCostUsd", () => {
  it("calcula el coste con los precios de Sonnet 5.5", () => {
    // 1.000 tokens de entrada (0,002 $) + 1.000 de salida (0,01 $)
    expect(estimateCostUsd({ inputTokens: 1000, outputTokens: 1000 })).toBeCloseTo(0.012);
  });
});
