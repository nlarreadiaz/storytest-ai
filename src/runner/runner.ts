import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunnerConfig } from "../config.js";
import type { GeneratedTest, TestResult, TestStatus } from "../types.js";

/**
 * Pipeline step 3: run the generated test with Playwright.
 *
 * Each attempt lives in its own folder (so screenshots are not overwritten):
 *   runs/<runId>/attempt-<n>/
 *     tests/story.spec.ts      <- the test Claude wrote
 *     playwright.config.mjs    <- config generated for this run
 *     results.json             <- JSON reporter output
 *     artifacts/               <- screenshots and traces of failures
 *
 * Careful: this code comes from an AI. Run it only against test sites,
 * or inside Docker (see Dockerfile).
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
      `Playwright did not produce ${resultsPath}. The generated test probably does not compile.\n` +
        output.slice(-2000),
    );
  }
  return parsePlaywrightJson(JSON.parse(raw));
}

/** Folder of one attempt: runs/<runId>/attempt-<n> (absolute path). */
export function attemptDir(runsDir: string, runId: string, attempt: number): string {
  return path.resolve(runsDir, runId, `attempt-${attempt}`);
}

/** Signature of the test runner (replaceable in unit tests). */
export type TestRunner = typeof runGeneratedTest;

/** Playwright config for one run: screenshot only on failure, JSON reporter. */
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
 * Runs `npx playwright test --config <path>`.
 * When tests fail Playwright exits with code 1: that is NOT our error, it is
 * exactly what we want to detect. So the promise is not rejected because of
 * the exit code, only if the process cannot be started.
 *
 * By default Playwright's output is captured and hidden (errors already go
 * to the report). With STORYTEST_VERBOSE=1 it is shown in the terminal.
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

// ---------- Parsing Playwright's JSON reporter ----------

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

/** Removes the ANSI color codes Playwright puts in error messages. */
export function stripAnsi(s: string): string {
  return s.replace(/\u001b\[[0-9;]*m/g, "");
}

/**
 * Converts Playwright's JSON into our list of TestResult.
 * Suites can be nested (describe inside describe), so they are
 * walked recursively.
 */
export function parsePlaywrightJson(report: PwReport): TestResult[] {
  const results: TestResult[] = [];

  const visit = (suite: PwSuite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests) {
        const last = t.results.at(-1); // last retry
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

  // Global errors (e.g. the file does not compile) are reported as one failed test.
  if (results.length === 0 && report.errors?.length) {
    results.push({
      title: "The generated test could not be loaded",
      status: "failed",
      durationMs: 0,
      error: stripAnsi(report.errors.map((e) => e.message ?? "").join("\n")),
    });
  }
  return results;
}
