import { describe, expect, it } from "vitest";
import { renderHtmlReport, renderMarkdownReport } from "../../src/report/report.js";
import { cleanCode } from "../../src/agent/generator.js";
import type { RunReport } from "../../src/types.js";

const report: RunReport = {
  runId: "r1",
  startedAt: "2026-12-30T10:00:00Z",
  input: { url: "https://www.saucedemo.com", story: "Como usuario <script>alert(1)</script>" },
  results: [
    { title: "login ok", status: "passed", durationMs: 100 },
    {
      title: "título en español",
      status: "failed",
      durationMs: 900,
      error: "Expected: Productos",
      failureKind: "app-bug",
      screenshotPath: "/runs/r1/attempt-2/artifacts/shot.png",
    },
  ],
  attempts: [
    { number: 1, kind: "generate", results: [] },
    { number: 2, kind: "fix", results: [] },
  ],
  coverage: [{ criterion: "Login correcto", testTitle: "login ok" }],
  bugs: [
    {
      testTitle: "título en español",
      title: "El título del catálogo sale en inglés",
      severity: "baja",
      stepsToReproduce: ["Entrar con standard_user"],
      expected: "Productos",
      actual: "Products",
      screenshotPath: "/runs/r1/attempt-2/artifacts/shot.png",
    },
  ],
  model: "claude-sonnet-5-5",
  usage: { inputTokens: 3000, outputTokens: 1500 },
};

describe("renderMarkdownReport (completo)", () => {
  const md = renderMarkdownReport(report, "/runs/r1");

  it("incluye intentos, cobertura, coste y bugs", () => {
    expect(md).toContain("2 (1 autocorrección)");
    expect(md).toContain("| Login correcto | login ok |");
    expect(md).toContain("~$0.0210");
    expect(md).toContain("## Bugs encontrados");
    expect(md).toContain("El título del catálogo sale en inglés");
  });

  it("usa rutas relativas para las capturas", () => {
    expect(md).toContain("](attempt-2/artifacts/shot.png)");
  });

  it("no repite como 'Fallo' lo que ya tiene bug report", () => {
    expect(md).not.toContain("## Fallos");
  });
});

describe("renderHtmlReport", () => {
  const html = renderHtmlReport(report, "/runs/r1");

  it("escapa el HTML de la historia", () => {
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("muestra el resumen y la captura del bug", () => {
    expect(html).toContain("1/2 pasados");
    expect(html).toContain('src="attempt-2/artifacts/shot.png"');
  });
});

describe("cleanCode", () => {
  it("quita el bloque markdown si el modelo lo añade", () => {
    expect(cleanCode("```ts\ntest();\n```")).toBe("test();");
  });
  it("deja el código tal cual si no hay bloque", () => {
    expect(cleanCode("  test();  ")).toBe("test();");
  });
});
