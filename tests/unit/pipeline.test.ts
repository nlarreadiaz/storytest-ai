import { describe, expect, it } from "vitest";
import { FakeLlm, parseStructured } from "../../src/agent/llm.js";
import { runPipeline } from "../../src/agent/pipeline.js";
import { WriteTestSchema } from "../../src/agent/generator.js";
import type { TestRunner } from "../../src/runner/runner.js";
import type { BugReport, PageSnapshot, TestResult } from "../../src/types.js";

const snapshot: PageSnapshot = {
  url: "https://www.saucedemo.com/",
  title: "Swag Labs",
  elements: [{ role: "button", name: "Login", locator: '[data-test="login-button"]' }],
};
const explore = async () => snapshot;
const config = { runsDir: "runs", timeoutMs: 1000, maxFixes: 2 };
const input = { url: "https://www.saucedemo.com", story: "Como usuario quiero iniciar sesión..." };

const writeTest = (code: string) => ({
  coverage: [{ criterion: "Login correcto", testTitle: "login ok" }],
  code,
});
const bugReport = {
  title: "El título del catálogo no está en español",
  severity: "baja",
  stepsToReproduce: ["Iniciar sesión con standard_user"],
  expected: "Productos",
  actual: "Products",
};

/** Runner falso: devuelve resultados preparados por intento y guarda el código recibido. */
function fakeRunner(perAttempt: TestResult[][]) {
  const codes: string[] = [];
  const run: TestRunner = async (_c, _id, test, attempt = 1) => {
    codes.push(test.code);
    return perAttempt[attempt - 1];
  };
  return { run, codes };
}

const actionTimeout: TestResult = {
  title: "login ok",
  status: "failed",
  durationMs: 30000,
  error: "locator.click: Timeout 30000ms exceeded.",
};
const assertionFail: TestResult = {
  title: "login ok",
  status: "failed",
  durationMs: 800,
  error: 'expect(locator).toHaveText(expected) failed\nExpected: "Productos"\nReceived: "Products"',
  screenshotPath: "/no/existe.png",
};

describe("runPipeline", () => {
  it("todo pasa a la primera: un intento, sin correcciones ni bug reports", async () => {
    const llm = new FakeLlm([writeTest("// v1")]);
    const runner = fakeRunner([[{ title: "login ok", status: "passed", durationMs: 100 }]]);

    const report = await runPipeline(input, config, "r1", { llm, explore, runTests: runner.run });

    expect(report.attempts).toHaveLength(1);
    expect(report.bugs).toEqual([]);
    expect(llm.requests).toHaveLength(1);
    expect(report.coverage?.[0].testTitle).toBe("login ok");
  });

  it("corrige un error del test y luego reporta el bug de la app", async () => {
    const llm = new FakeLlm([writeTest("// v1"), writeTest("// v2 corregido"), bugReport]);
    const runner = fakeRunner([[actionTimeout], [assertionFail]]);
    const issues: BugReport[] = [];

    const report = await runPipeline(input, config, "r2", {
      llm,
      explore,
      runTests: runner.run,
      createIssue: async (bug) => {
        issues.push(bug);
        return "https://github.com/x/y/issues/1";
      },
    });

    // Intento 1 con v1, intento 2 con el código corregido
    expect(runner.codes).toEqual(["// v1", "// v2 corregido"]);
    expect(report.attempts?.map((a) => a.kind)).toEqual(["generate", "fix"]);

    // Al corregir, Claude recibe el error del test
    const fixPrompt = llm.requests[1].content[0];
    expect(fixPrompt.type === "text" && fixPrompt.text).toContain("locator.click: Timeout");

    // El fallo final es un bug de la app -> bug report + issue
    expect(report.results[0].failureKind).toBe("app-bug");
    expect(report.bugs).toHaveLength(1);
    expect(report.bugs?.[0].title).toBe(bugReport.title);
    expect(report.bugs?.[0].issueUrl).toBe("https://github.com/x/y/issues/1");
    expect(issues).toHaveLength(1);

    // 3 llamadas a la IA, tokens sumados
    expect(llm.requests.map((r) => r.toolName)).toEqual(["write_test", "write_test", "write_bug_report"]);
    expect(report.usage).toEqual({ inputTokens: 3000, outputTokens: 1500 });
  });

  it("no reintenta más de maxFixes veces", async () => {
    const llm = new FakeLlm([writeTest("v1"), writeTest("v2"), writeTest("v3")]);
    const runner = fakeRunner([[actionTimeout], [actionTimeout], [actionTimeout]]);

    const report = await runPipeline(input, config, "r3", { llm, explore, runTests: runner.run });

    expect(report.attempts).toHaveLength(3); // 1 + 2 correcciones
    expect(report.results[0].failureKind).toBe("test-error");
    expect(report.bugs).toEqual([]); // los errores del test no generan bug reports
  });

  it("con maxFixes = 0 no corrige nada", async () => {
    const llm = new FakeLlm([writeTest("v1")]);
    const runner = fakeRunner([[actionTimeout]]);

    const report = await runPipeline(input, { ...config, maxFixes: 0 }, "r4", {
      llm,
      explore,
      runTests: runner.run,
    });

    expect(report.attempts).toHaveLength(1);
    expect(llm.requests).toHaveLength(1);
  });
});

describe("salida estructurada", () => {
  it("rechaza respuestas que no cumplen el esquema", () => {
    expect(() => parseStructured(WriteTestSchema, { code: "" }, "write_test")).toThrow(
      /write_test no válida/,
    );
  });

  it("acepta respuestas válidas", () => {
    const data = parseStructured(WriteTestSchema, writeTest("test()"), "write_test");
    expect(data.code).toBe("test()");
  });
});

import { parseJsonText, toApiSchema } from "../../src/agent/llm.js";
import { BugReportSchema } from "../../src/agent/bug-report.js";

describe("toApiSchema", () => {
  it("quita las restricciones que structured outputs no admite", () => {
    const schema = JSON.stringify(toApiSchema(WriteTestSchema));
    expect(schema).not.toContain("minLength");
    expect(schema).not.toContain("$schema");
    expect(schema).toContain('"additionalProperties":false');
  });

  it("mantiene los enum (severidad del bug report)", () => {
    expect(JSON.stringify(toApiSchema(BugReportSchema))).toContain('"enum":["crítica","alta","media","baja"]');
  });
});

describe("parseJsonText", () => {
  it("parsea JSON directo", () => {
    expect(parseJsonText('{"a":1}', "t")).toEqual({ a: 1 });
  });
  it("tolera un bloque ```json", () => {
    expect(parseJsonText('```json\n{"a":1}\n```', "t")).toEqual({ a: 1 });
  });
  it("da un error claro si no es JSON", () => {
    expect(() => parseJsonText("hola", "write_test")).toThrow(/write_test no es JSON/);
  });
});
