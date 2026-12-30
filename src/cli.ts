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
import { runGeneratedTest } from "./runner/runner.js";
import { estimateCostUsd, saveReport, summarize } from "./report/report.js";
import { createGithubIssue } from "./report/github.js";
import type { RunReport } from "./types.js";

const program = new Command();

program
  .name("storytest")
  .description("Genera y ejecuta tests de Playwright a partir de una historia de usuario")
  .version("0.2.0");

const newRunId = () => new Date().toISOString().replace(/[:.]/g, "-");

/** Resumen corto en la terminal; el detalle va en report.md / report.html. */
function printSummary(report: RunReport, reportPath: string) {
  console.log("");
  for (const r of report.results) {
    const kind = r.failureKind === "app-bug" ? " [bug de la app]" : r.failureKind ? " [error del test]" : "";
    console.log(`  ${r.status === "passed" ? "✔" : "✖"} ${r.title}${kind} (${r.durationMs} ms)`);
  }
  const { passed, total } = summarize(report.results);
  console.log(`\n${passed}/${total} tests pasados`);
  if (report.bugs?.length) console.log(`${report.bugs.length} bug report(s) generados`);
  if (report.usage) {
    console.log(
      `Tokens: ${report.usage.inputTokens} entrada / ${report.usage.outputTokens} salida (~$${estimateCostUsd(report.usage).toFixed(4)})`,
    );
  }
  console.log(`Informe: ${reportPath}`);
  console.log(`         ${reportPath.replace(/\.md$/, ".html")}`);
  // Código de salida útil en CI: 1 si algo falló
  process.exitCode = passed === total ? 0 : 1;
}

// storytest run: el pipeline completo
program
  .command("run")
  .description("Explora, genera con Claude, ejecuta, autocorrige y redacta bug reports")
  .requiredOption("-u, --url <url>", "URL de la página a probar")
  .requiredOption("-s, --story <file>", "Archivo .md con la historia de usuario")
  .option("--max-fixes <n>", "Rondas máximas de autocorrección (sobrescribe .env)")
  .option("--create-issue <owner/repo>", "Crea un issue de GitHub por cada bug (requiere gh)")
  .action(
    async (opts: { url: string; story: string; maxFixes?: string; createIssue?: string }) => {
      const config = loadConfig();
      if (opts.maxFixes !== undefined) config.maxFixes = Number(opts.maxFixes);
      const story = await readFile(opts.story, "utf8");
      const runId = newRunId();
      const runDir = path.resolve(config.runsDir, runId);

      const report = await runPipeline({ url: opts.url, story }, config, runId, {
        llm: new AnthropicLlm(config.apiKey, config.model),
        explore: explorePage,
        runTests: runGeneratedTest,
        createIssue: opts.createIssue
          ? (bug, i) => createGithubIssue(opts.createIssue!, bug, runDir, i)
          : undefined,
        log: console.log,
      });

      printSummary(report, await saveReport(config.runsDir, report));
    },
  );

// storytest explore: solo el paso 1
program
  .command("explore")
  .description("Abre la URL y muestra los elementos interactivos detectados")
  .requiredOption("-u, --url <url>", "URL de la página a explorar")
  .action(async (opts: { url: string }) => {
    const snapshot = await explorePage(opts.url);
    console.log(snapshotToPrompt(snapshot));
  });

// storytest generate: pasos 1 y 2, sin ejecutar
program
  .command("generate")
  .description("Explora la URL y genera el test con Claude (sin ejecutarlo)")
  .requiredOption("-u, --url <url>", "URL de la página a probar")
  .requiredOption("-s, --story <file>", "Archivo .md con la historia de usuario")
  .action(async (opts: { url: string; story: string }) => {
    const config = loadConfig();
    const story = await readFile(opts.story, "utf8");
    const runId = newRunId();
    const llm = new AnthropicLlm(config.apiKey, config.model);

    console.log(`▶ Explorando ${opts.url}...`);
    const snapshot = await explorePage(opts.url);
    console.log(`  ${snapshot.elements.length} elementos encontrados`);

    console.log(`▶ Generando test con ${config.model}...`);
    const test = await generateTest(llm, story, snapshot);
    const filePath = await saveGeneratedTest(config.runsDir, runId, test);

    console.log(`✔ Test guardado en ${filePath}`);
    for (const c of test.coverage ?? []) console.log(`  • ${c.criterion} → ${c.testTitle}`);
    if (test.usage) {
      console.log(
        `  Tokens: ${test.usage.inputTokens} entrada / ${test.usage.outputTokens} salida (~$${estimateCostUsd(test.usage).toFixed(4)})`,
      );
    }
    console.log("\n" + test.code);
  });

// storytest exec: ejecutar un test que ya existe (gratis, sin llamar a Claude)
program
  .command("exec")
  .description("Ejecuta un .spec.ts existente y genera el informe (no usa la API)")
  .requiredOption("-f, --file <spec>", "Archivo .spec.ts a ejecutar")
  .option("-u, --url <url>", "URL probada (solo para el informe)", "-")
  .action(async (opts: { file: string; url: string }) => {
    const config = loadRunnerConfig();
    const code = await readFile(opts.file, "utf8");
    const runId = newRunId();
    const startedAt = new Date().toISOString();

    console.log(`▶ Ejecutando ${opts.file}...`);
    const results = classifyResults(
      await runGeneratedTest(config, runId, { fileName: path.basename(opts.file), code }),
    );

    const report: RunReport = {
      runId,
      input: { url: opts.url, story: `(test existente: ${opts.file})` },
      startedAt,
      finishedAt: new Date().toISOString(),
      results,
    };
    printSummary(report, await saveReport(config.runsDir, report));
  });

program.parseAsync().catch((err: unknown) => {
  console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
