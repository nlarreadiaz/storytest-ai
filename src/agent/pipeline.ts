import type { RunnerConfig } from "../config.js";
import type { TestRunner } from "../runner/runner.js";
import type {
  Attempt,
  BugReport,
  PageSnapshot,
  RunReport,
  StoryInput,
  Usage,
} from "../types.js";
import { writeBugReport } from "./bug-report.js";
import { classifyResults } from "./classify.js";
import { fixTest, generateTest } from "./generator.js";
import { addUsage, type LlmClient } from "./llm.js";

/**
 * El pipeline completo, con sus dependencias inyectadas para poder testearlo
 * sin navegador ni API (ver tests/unit/pipeline.test.ts).
 *
 *   explorar -> generar -> ejecutar -> ¿fallos del test? -> corregir -> ejecutar ...
 *                                    -> ¿bugs de la app?  -> bug report (+ issue)
 */
export interface PipelineDeps {
  llm: LlmClient;
  explore: (url: string) => Promise<PageSnapshot>;
  runTests: TestRunner;
  /** Si se pasa, se crea un issue por cada bug y devuelve su URL. */
  createIssue?: (bug: BugReport, index: number) => Promise<string>;
  log?: (msg: string) => void;
}

export async function runPipeline(
  input: StoryInput,
  config: RunnerConfig,
  runId: string,
  deps: PipelineDeps,
): Promise<RunReport> {
  const log = deps.log ?? (() => {});
  const startedAt = new Date().toISOString();
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };

  log(`▶ Explorando ${input.url}...`);
  const snapshot = await deps.explore(input.url);
  log(`  ${snapshot.elements.length} elementos encontrados`);

  log(`▶ Generando test con ${deps.llm.model}...`);
  let test = await generateTest(deps.llm, input.story, snapshot);
  usage = addUsage(usage, test.usage!);

  const attempts: Attempt[] = [];
  const maxAttempts = 1 + config.maxFixes;

  for (let n = 1; n <= maxAttempts; n++) {
    log(`▶ Ejecutando tests (intento ${n}/${maxAttempts})...`);
    const results = classifyResults(await deps.runTests(config, runId, test, n));
    attempts.push({ number: n, kind: n === 1 ? "generate" : "fix", results });

    const testErrors = results.filter((r) => r.failureKind === "test-error");
    if (testErrors.length === 0 || n === maxAttempts) break;

    log(`  ${testErrors.length} fallo(s) del propio test → pidiendo corrección a Claude...`);
    test = await fixTest(deps.llm, input.story, snapshot, test, testErrors);
    usage = addUsage(usage, test.usage!);
  }

  const finalResults = attempts.at(-1)!.results;

  // Bug reports solo para los fallos que son de la aplicación
  const bugs: BugReport[] = [];
  const appBugs = finalResults.filter((r) => r.failureKind === "app-bug");
  if (appBugs.length > 0) log(`▶ Redactando ${appBugs.length} bug report(s) con la captura...`);

  for (const failure of appBugs) {
    const { bug, usage: u } = await writeBugReport(deps.llm, {
      story: input.story,
      url: input.url,
      code: test.code,
      failure,
    });
    usage = addUsage(usage, u);
    if (deps.createIssue) {
      bug.issueUrl = await deps.createIssue(bug, bugs.length + 1);
      log(`  Issue creado: ${bug.issueUrl}`);
    }
    bugs.push(bug);
  }

  return {
    runId,
    input,
    startedAt,
    finishedAt: new Date().toISOString(),
    results: finalResults,
    attempts,
    coverage: test.coverage,
    bugs,
    model: deps.llm.model,
    usage,
  };
}
