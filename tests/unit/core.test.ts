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
