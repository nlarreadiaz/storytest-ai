import type { RunnerConfig } from "../config.js";
import { t } from "../i18n.js";
import type { TestRunner } from "../runner/runner.js";
import type { Attempt, BugReport, PageSnapshot, RunReport, StoryInput, Usage } from "../types.js";
import { writeBugReport } from "./bug-report.js";
import { classifyResults } from "./classify.js";
import { fixTest, generateTest } from "./generator.js";
import { addUsage, type LlmClient } from "./llm.js";

/**
 * The full pipeline, with its dependencies injected so it can be tested
 * without a browser or the API (see tests/unit/pipeline.test.ts).
 *
 *   explore -> generate -> run -> test errors? -> fix -> run ...
 *                              -> app bugs?    -> bug report (+ issue)
 */
export interface PipelineDeps {
  llm: LlmClient;
  explore: (url: string) => Promise<PageSnapshot>;
  runTests: TestRunner;
  /** If given, an issue is created for each bug and its URL returned. */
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
  const lang = config.lang ?? "en";
  const m = t(lang);
  const startedAt = new Date().toISOString();
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };

  log(m.exploring(input.url));
  const snapshot = await deps.explore(input.url);
  log(m.elementsFound(snapshot.elements.length));

  log(m.generating(deps.llm.model));
  let test = await generateTest(deps.llm, input.story, snapshot, lang);
  usage = addUsage(usage, test.usage!);

  const attempts: Attempt[] = [];
  const maxAttempts = 1 + config.maxFixes;

  for (let n = 1; n <= maxAttempts; n++) {
    log(m.running(n, maxAttempts));
    const results = classifyResults(await deps.runTests(config, runId, test, n));
    attempts.push({ number: n, kind: n === 1 ? "generate" : "fix", results });

    const testErrors = results.filter((r) => r.failureKind === "test-error");
    if (testErrors.length === 0 || n === maxAttempts) break;

    log(m.askingFix(testErrors.length));
    test = await fixTest(deps.llm, input.story, snapshot, test, testErrors, lang);
    usage = addUsage(usage, test.usage!);
  }

  const finalResults = attempts.at(-1)!.results;

  // Bug reports only for failures caused by the application
  const bugs: BugReport[] = [];
  const appBugs = finalResults.filter((r) => r.failureKind === "app-bug");
  if (appBugs.length > 0) log(m.writingBugs(appBugs.length));

  for (const failure of appBugs) {
    const { bug, usage: u } = await writeBugReport(deps.llm, {
      story: input.story,
      url: input.url,
      code: test.code,
      failure,
      lang,
    });
    usage = addUsage(usage, u);
    if (deps.createIssue) {
      bug.issueUrl = await deps.createIssue(bug, bugs.length + 1);
      log(m.issueCreated(bug.issueUrl));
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
    lang,
  };
}
