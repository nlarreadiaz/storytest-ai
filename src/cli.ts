#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { loadConfig, loadRunnerConfig } from "./config.js";
import { explorePage, snapshotToPrompt } from "./agent/explorer.js";
import { generateTest, saveGeneratedTest } from "./agent/generator.js";
import { AnthropicLlm } from "./agent/llm.js";
import { runPipeline } from "./agent/pipeline.js";
import { classifyResults } from "./agent/classify.js";
import { t } from "./i18n.js";
import { runGeneratedTest } from "./runner/runner.js";
import { estimateCostUsd, saveReport, summarize } from "./report/report.js";
import { createGithubIssue } from "./report/github.js";
import type { RunReport } from "./types.js";

const program = new Command();

program
  .name("storytest")
  .description("Generates and runs Playwright tests from a user story with Claude")
  .version("1.0.0");

const newRunId = () => new Date().toISOString().replace(/[:.]/g, "-");

/** Short summary in the terminal; details go to report.md / report.html. */
function printSummary(report: RunReport, reportPath: string) {
  const m = t(report.lang);
  console.log("");
  for (const r of report.results) {
    const kind =
      r.failureKind === "app-bug" ? ` ${m.tagAppBug}` : r.failureKind ? ` ${m.tagTestError}` : "";
    console.log(`  ${r.status === "passed" ? "✔" : "✖"} ${r.title}${kind} (${r.durationMs} ms)`);
  }
  const { passed, total } = summarize(report.results);
  console.log(`\n${m.passedSummary(passed, total)}`);
  if (report.bugs?.length) console.log(m.bugsGenerated(report.bugs.length));
  if (report.usage) {
    console.log(
      m.tokens(report.usage.inputTokens, report.usage.outputTokens, estimateCostUsd(report.usage).toFixed(4)),
    );
  }
  console.log(`${m.reportAt} ${reportPath}`);
  console.log(`${" ".repeat(m.reportAt.length)} ${reportPath.replace(/\.md$/, ".html")}`);
  // Useful exit code for CI: 1 if anything failed
  process.exitCode = passed === total ? 0 : 1;
}

// storytest run: the full pipeline
program
  .command("run")
  .description("Explore, generate with Claude, run, self-correct and write bug reports")
  .requiredOption("-u, --url <url>", "URL of the page to test")
  .requiredOption("-s, --story <file>", ".md file with the user story")
  .option("--max-fixes <n>", "Maximum self-correction rounds (overrides .env)")
  .option("--create-issue <owner/repo>", "Create a GitHub issue for each bug (requires gh)")
  .option("--lang <en|es>", "Language of the output (overrides STORYTEST_LANG)")
  .action(
    async (opts: {
      url: string;
      story: string;
      maxFixes?: string;
      createIssue?: string;
      lang?: string;
    }) => {
      const config = loadConfig(opts.lang ? { ...process.env, STORYTEST_LANG: opts.lang } : process.env);
      if (opts.maxFixes !== undefined) config.maxFixes = Number(opts.maxFixes);
      const story = await readFile(opts.story, "utf8");
      const runId = newRunId();
      const runDir = path.resolve(config.runsDir, runId);

      const report = await runPipeline({ url: opts.url, story }, config, runId, {
        llm: new AnthropicLlm(config.apiKey, config.model),
        explore: explorePage,
        runTests: runGeneratedTest,
        createIssue: opts.createIssue
          ? (bug, i) => createGithubIssue(opts.createIssue!, bug, runDir, i, config.lang)
          : undefined,
        log: console.log,
      });

      printSummary(report, await saveReport(config.runsDir, report));
    },
  );

// storytest explore: step 1 only
program
  .command("explore")
  .description("Open the URL and list the interactive elements found")
  .requiredOption("-u, --url <url>", "URL of the page to explore")
  .action(async (opts: { url: string }) => {
    const snapshot = await explorePage(opts.url);
    console.log(snapshotToPrompt(snapshot));
  });

// storytest generate: steps 1 and 2, without running
program
  .command("generate")
  .description("Explore the URL and generate the test with Claude (without running it)")
  .requiredOption("-u, --url <url>", "URL of the page to test")
  .requiredOption("-s, --story <file>", ".md file with the user story")
  .option("--lang <en|es>", "Language of the output (overrides STORYTEST_LANG)")
  .action(async (opts: { url: string; story: string; lang?: string }) => {
    const config = loadConfig(opts.lang ? { ...process.env, STORYTEST_LANG: opts.lang } : process.env);
    const m = t(config.lang);
    const story = await readFile(opts.story, "utf8");
    const runId = newRunId();
    const llm = new AnthropicLlm(config.apiKey, config.model);

    console.log(m.exploring(opts.url));
    const snapshot = await explorePage(opts.url);
    console.log(m.elementsFound(snapshot.elements.length));

    console.log(m.generating(config.model));
    const test = await generateTest(llm, story, snapshot, config.lang);
    const filePath = await saveGeneratedTest(config.runsDir, runId, test);

    console.log(m.testSaved(filePath));
    for (const c of test.coverage ?? []) console.log(`  • ${c.criterion} → ${c.testTitle}`);
    if (test.usage) {
      console.log(
        "  " + m.tokens(test.usage.inputTokens, test.usage.outputTokens, estimateCostUsd(test.usage).toFixed(4)),
      );
    }
    console.log("\n" + test.code);
  });

// storytest exec: run an existing test (free, no Claude call)
program
  .command("exec")
  .description("Run an existing .spec.ts and create the report (does not use the API)")
  .requiredOption("-f, --file <spec>", ".spec.ts file to run")
  .option("-u, --url <url>", "Tested URL (only for the report)", "-")
  .option("--lang <en|es>", "Language of the output (overrides STORYTEST_LANG)")
  .action(async (opts: { file: string; url: string; lang?: string }) => {
    const config = loadRunnerConfig(opts.lang ? { ...process.env, STORYTEST_LANG: opts.lang } : process.env);
    const m = t(config.lang);
    const code = await readFile(opts.file, "utf8");
    const runId = newRunId();
    const startedAt = new Date().toISOString();

    console.log(m.executing(opts.file));
    const results = classifyResults(
      await runGeneratedTest(config, runId, { fileName: path.basename(opts.file), code }),
    );

    const report: RunReport = {
      runId,
      input: { url: opts.url, story: m.existingTest(opts.file) },
      startedAt,
      finishedAt: new Date().toISOString(),
      results,
      lang: config.lang,
    };
    printSummary(report, await saveReport(config.runsDir, report));
  });

program.parseAsync().catch((err: unknown) => {
  console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
