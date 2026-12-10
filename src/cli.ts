#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { Command } from "commander";
import { loadConfig } from "./config.js";
import { explorePage, snapshotToPrompt } from "./agent/explorer.js";
import { generateTest, saveGeneratedTest } from "./agent/generator.js";
import { runGeneratedTest } from "./runner/runner.js";
import { renderMarkdownReport } from "./report/report.js";
import type { RunReport } from "./types.js";

const program = new Command();

program
  .name("storytest")
  .description("Genera y ejecuta tests de Playwright a partir de una historia de usuario")
  .version("0.1.0");

program
  .command("run")
  .description("Explora la URL, genera tests con Claude, los ejecuta y crea un informe")
  .requiredOption("-u, --url <url>", "URL de la página a probar")
  .requiredOption("-s, --story <file>", "Archivo .md con la historia de usuario")
  .action(async (opts: { url: string; story: string }) => {
    const config = loadConfig();
    const story = await readFile(opts.story, "utf8");
    const runId = new Date().toISOString().replace(/[:.]/g, "-");

    console.log(`▶ Explorando ${opts.url}...`);
    const snapshot = await explorePage(opts.url);

    console.log(`▶ Generando tests con ${config.model}...`);
    const test = await generateTest(config, story, snapshot);

    console.log("▶ Ejecutando tests...");
    const results = await runGeneratedTest(config, runId, test);

    const report: RunReport = {
      runId,
      input: { url: opts.url, story },
      startedAt: new Date().toISOString(),
      results,
    };
    console.log(renderMarkdownReport(report));
  });
program
  .command("explore")
  .description("Abre la URL y muestra los elementos interactivos detectados")
  .requiredOption("-u, --url <url>", "URL de la página a explorar")
  .action(async (opts: { url: string }) => {
    const snapshot = await explorePage(opts.url);
    console.log(snapshotToPrompt(snapshot));
  });
program
  .command("generate")
  .description("Explora la URL y genera el test con Claude (sin ejecutarlo)")
  .requiredOption("-u, --url <url>", "URL de la página a probar")
  .requiredOption("-s, --story <file>", "Archivo .md con la historia de usuario")
  .action(async (opts: { url: string; story: string }) => {
    const config = loadConfig();
    const story = await readFile(opts.story, "utf8");
    const runId = new Date().toISOString().replace(/[:.]/g, "-");

    console.log(`▶ Explorando ${opts.url}...`);
    const snapshot = await explorePage(opts.url);
    console.log(`  ${snapshot.elements.length} elementos encontrados`);

    console.log(`▶ Generando test con ${config.model}...`);
    const test = await generateTest(config, story, snapshot);
    const filePath = await saveGeneratedTest(config.runsDir, runId, test);

    console.log(`✔ Test guardado en ${filePath}`);
    if (test.usage) {
      console.log(`  Tokens: ${test.usage.inputTokens} entrada / ${test.usage.outputTokens} salida`);
    }
    console.log("\n" + test.code);
  });


program.parseAsync().catch((err: unknown) => {
  console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
