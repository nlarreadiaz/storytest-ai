import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunnerConfig } from "../config.js";
import type { GeneratedTest, TestResult, TestStatus } from "../types.js";

/**
 * Paso 3 del pipeline: ejecutar el test generado con Playwright.
 *
 * Cada intento vive en su propia carpeta (así no se pisan las capturas):
 *   runs/<runId>/attempt-<n>/
 *     tests/story.spec.ts      <- el test que escribió Claude
 *     playwright.config.mjs    <- config generada para esta ejecución
 *     results.json             <- salida del reporter JSON
 *     artifacts/               <- capturas y trazas de los fallos
 *
 * Ojo: el código viene de una IA. Ejecútalo solo contra webs de prueba;
 * en la semana 3 lo meteremos en Docker.
 */
export async function runGeneratedTest(
  config: RunnerConfig,
  runId: string,
  test: GeneratedTest,
  attempt = 1,
): Promise<TestResult[]> {
  const runDir = attemptDir(config.runsDir, runId, attempt);
  await mkdir(path.join(runDir, "tests"), { recursive: true });
  await writeFile(path.join(runDir, "tests", test.fileName), test.code + "\n", "utf8");

  const configPath = path.join(runDir, "playwright.config.mjs");
  const resultsPath = path.join(runDir, "results.json");
  await writeFile(configPath, buildPlaywrightConfig(config.timeoutMs), "utf8");

  const { output } = await runPlaywright(configPath, config.verbose ?? false);

  let raw: string;
  try {
    raw = await readFile(resultsPath, "utf8");
  } catch {
    throw new Error(
      `Playwright no generó ${resultsPath}. Probablemente el test generado no compila.\n` +
        output.slice(-2000),
    );
  }
  return parsePlaywrightJson(JSON.parse(raw));
}

/** Carpeta de un intento: runs/<runId>/attempt-<n> (ruta absoluta). */
export function attemptDir(runsDir: string, runId: string, attempt: number): string {
  return path.resolve(runsDir, runId, `attempt-${attempt}`);
}

/** Firma de la función que ejecuta tests (se puede sustituir en los tests). */
export type TestRunner = typeof runGeneratedTest;

/** Config de Playwright para una ejecución: captura solo si falla, reporter JSON. */
export function buildPlaywrightConfig(timeoutMs: number): string {
  return `export default {
  testDir: "./tests",
  outputDir: "./artifacts",
  timeout: ${timeoutMs},
  retries: 0,
  workers: 1,
  reporter: [["json", { outputFile: "results.json" }]],
  use: {
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
};
`;
}

/**
 * Lanza `npx playwright test --config <ruta>`.
 * Si hay tests que fallan, Playwright sale con código 1: eso NO es un error
 * nuestro, es justo lo que queremos detectar. Por eso no rechazamos la promesa
 * por el código de salida; solo si el proceso no se puede lanzar.
 *
 * Por defecto la salida de Playwright se captura y no se muestra (los errores
 * ya van al informe). Con STORYTEST_VERBOSE=1 se ve en la terminal.
 */
function runPlaywright(
  configPath: string,
  verbose: boolean,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("npx", ["playwright", "test", "--config", configPath], {
      stdio: verbose ? ["ignore", "inherit", "inherit"] : ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout?.on("data", (d) => (output += d));
    child.stderr?.on("data", (d) => (output += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
  });
}

// ---------- Parseo del reporter JSON de Playwright ----------

interface PwAttachment {
  name: string;
  path?: string;
}
interface PwResult {
  status: string;
  duration: number;
  error?: { message?: string };
  attachments?: PwAttachment[];
}
interface PwTest {
  results: PwResult[];
}
interface PwSpec {
  title: string;
  tests: PwTest[];
}
interface PwSuite {
  specs?: PwSpec[];
  suites?: PwSuite[];
}
interface PwReport {
  suites?: PwSuite[];
  errors?: { message?: string }[];
}

const STATUSES: TestStatus[] = ["passed", "failed", "skipped", "timedOut"];

/** Quita los códigos de color ANSI que Playwright mete en los mensajes de error. */
export function stripAnsi(s: string): string {
  return s.replace(/\u001b\[[0-9;]*m/g, "");
}

/**
 * Convierte el JSON de Playwright a nuestra lista de TestResult.
 * Los suites pueden anidarse (describe dentro de describe), así que
 * los recorremos de forma recursiva.
 */
export function parsePlaywrightJson(report: PwReport): TestResult[] {
  const results: TestResult[] = [];

  const visit = (suite: PwSuite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests) {
        const last = t.results.at(-1); // el último intento
        if (!last) continue;
        const status = STATUSES.includes(last.status as TestStatus)
          ? (last.status as TestStatus)
          : "failed";
        const screenshot = last.attachments?.find((a) => a.name === "screenshot");
        results.push({
          title: spec.title,
          status,
          durationMs: last.duration,
          error: last.error?.message ? stripAnsi(last.error.message) : undefined,
          screenshotPath: screenshot?.path,
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  };

  for (const suite of report.suites ?? []) visit(suite);

  // Errores globales (p. ej. el archivo no compila): los mostramos como un test fallido.
  if (results.length === 0 && report.errors?.length) {
    results.push({
      title: "El test generado no se pudo cargar",
      status: "failed",
      durationMs: 0,
      error: stripAnsi(report.errors.map((e) => e.message ?? "").join("\n")),
    });
  }
  return results;
}
