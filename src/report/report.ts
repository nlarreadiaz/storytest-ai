import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { renderBugMarkdown } from "../agent/bug-report.js";
import type { RunReport, TestResult, Usage } from "../types.js";

const ICON: Record<string, string> = {
  passed: "✅",
  failed: "❌",
  skipped: "⏭️",
  timedOut: "⏱️",
};

const KIND_LABEL: Record<string, string> = {
  "app-bug": "bug de la app",
  "test-error": "error del test (sin resolver)",
};

/** Precios de Sonnet 5.5 en $ por millón de tokens (entrada, salida). */
const PRICE_PER_MTOK = { input: 2, output: 10 };

/** Coste aproximado en dólares de las llamadas a Claude. */
export function estimateCostUsd(usage: Usage): number {
  return (
    (usage.inputTokens / 1_000_000) * PRICE_PER_MTOK.input +
    (usage.outputTokens / 1_000_000) * PRICE_PER_MTOK.output
  );
}

export function summarize(results: TestResult[]) {
  const passed = results.filter((r) => r.status === "passed").length;
  return { passed, total: results.length };
}

function rel(runDir: string | undefined, file: string | undefined): string | undefined {
  if (!file) return undefined;
  return runDir ? path.relative(runDir, file) : file;
}

/** Informe en Markdown de una ejecución. */
export function renderMarkdownReport(report: RunReport, runDir?: string): string {
  const { passed, total } = summarize(report.results);

  const rows = report.results.map((r) => {
    const kind = r.failureKind ? ` _(${KIND_LABEL[r.failureKind]})_` : "";
    return `| ${ICON[r.status] ?? "?"} | ${r.title}${kind} | ${r.durationMs} ms |`;
  });

  const meta = [
    `- **URL:** ${report.input.url}`,
    `- **Fecha:** ${report.startedAt}`,
    `- **Resultado:** ${passed}/${total} tests pasados`,
  ];
  if (report.attempts && report.attempts.length > 0) {
    const fixes = report.attempts.length - 1;
    meta.push(`- **Intentos:** ${report.attempts.length} (${fixes} autocorrección${fixes === 1 ? "" : "es"})`);
  }
  if (report.usage) {
    meta.push(
      `- **Modelo:** ${report.model ?? "?"}`,
      `- **Tokens:** ${report.usage.inputTokens} entrada / ${report.usage.outputTokens} salida` +
        ` (~$${estimateCostUsd(report.usage).toFixed(4)})`,
    );
  }

  const coverage = report.coverage?.length
    ? [
        "",
        "## Cobertura de criterios",
        "",
        "| Criterio | Test |",
        "|---|---|",
        ...report.coverage.map((c) => `| ${c.criterion} | ${c.testTitle} |`),
      ]
    : [];

  const history =
    report.attempts && report.attempts.length > 1
      ? [
          "",
          "## Historial de intentos",
          "",
          ...report.attempts.map((a) => {
            const s = summarize(a.results);
            return `- Intento ${a.number} (${a.kind === "generate" ? "generado" : "corregido"}): ${s.passed}/${s.total} pasados`;
          }),
        ]
      : [];

  const bugs = report.bugs?.length
    ? [
        "",
        "## Bugs encontrados",
        "",
        ...report.bugs.flatMap((b, i) => [
          `### ${i + 1}. ${b.title}${b.issueUrl ? ` ([issue](${b.issueUrl}))` : ""}`,
          "",
          renderBugMarkdown(b, rel(runDir, b.screenshotPath)),
          "",
        ]),
      ]
    : [];

  // Errores sin bug report (exec sin IA o errores del test sin resolver)
  const bugTitles = new Set(report.bugs?.map((b) => b.testTitle));
  const failures = report.results
    .filter((r) => r.status !== "passed" && r.error && !bugTitles.has(r.title))
    .map((r) => {
      const shot = rel(runDir, r.screenshotPath);
      return `### ${r.title}\n\n\`\`\`\n${r.error}\n\`\`\`${shot ? `\n\n![captura](${shot})` : ""}`;
    });

  return [
    `# Informe StoryTest AI — ${report.runId}`,
    "",
    ...meta,
    "",
    "## Historia de usuario",
    "",
    report.input.story.trim(),
    "",
    "## Resultados",
    "",
    "| Estado | Test | Duración |",
    "|---|---|---|",
    ...rows,
    ...coverage,
    ...history,
    ...bugs,
    ...(failures.length ? ["", "## Fallos", "", ...failures] : []),
    "",
  ].join("\n");
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Informe en HTML, autocontenido salvo las capturas (rutas relativas). */
export function renderHtmlReport(report: RunReport, runDir?: string): string {
  const { passed, total } = summarize(report.results);
  const ok = passed === total;

  const rows = report.results
    .map(
      (r) => `<tr class="${r.status}">
  <td>${ICON[r.status] ?? "?"}</td>
  <td>${esc(r.title)}${r.failureKind ? ` <span class="tag">${KIND_LABEL[r.failureKind]}</span>` : ""}</td>
  <td class="num">${r.durationMs} ms</td>
</tr>`,
    )
    .join("\n");

  const bugs = (report.bugs ?? [])
    .map((b, i) => {
      const shot = rel(runDir, b.screenshotPath);
      return `<article class="bug">
  <h3>${i + 1}. ${esc(b.title)} <span class="sev sev-${esc(b.severity)}">${esc(b.severity)}</span></h3>
  ${b.issueUrl ? `<p><a href="${esc(b.issueUrl)}">Ver issue en GitHub</a></p>` : ""}
  <p class="muted">Test: ${esc(b.testTitle)}</p>
  <h4>Pasos para reproducir</h4>
  <ol>${b.stepsToReproduce.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
  <p><strong>Esperado:</strong> ${esc(b.expected)}</p>
  <p><strong>Obtenido:</strong> ${esc(b.actual)}</p>
  ${b.notes ? `<p><strong>Notas:</strong> ${esc(b.notes)}</p>` : ""}
  ${shot ? `<img src="${esc(shot)}" alt="Captura del fallo">` : ""}
</article>`;
    })
    .join("\n");

  const bugTitles = new Set(report.bugs?.map((b) => b.testTitle));
  const failures = report.results
    .filter((r) => r.status !== "passed" && r.error && !bugTitles.has(r.title))
    .map((r) => {
      const shot = rel(runDir, r.screenshotPath);
      return `<article class="bug"><h3>${esc(r.title)}</h3><pre>${esc(r.error ?? "")}</pre>${
        shot ? `<img src="${esc(shot)}" alt="Captura del fallo">` : ""
      }</article>`;
    })
    .join("\n");

  const coverage = report.coverage?.length
    ? `<h2>Cobertura de criterios</h2><table><tr><th>Criterio</th><th>Test</th></tr>${report.coverage
        .map((c) => `<tr><td>${esc(c.criterion)}</td><td>${esc(c.testTitle)}</td></tr>`)
        .join("")}</table>`
    : "";

  const cost = report.usage
    ? `<span>${esc(report.model ?? "")} · ${report.usage.inputTokens + report.usage.outputTokens} tokens · ~$${estimateCostUsd(report.usage).toFixed(4)}</span>`
    : "";

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>StoryTest AI — ${esc(report.runId)}</title>
<style>
  :root { --ok:#1a7f37; --ko:#cf222e; --muted:#6e7781; --line:#d0d7de; }
  body { font: 15px/1.5 system-ui, -apple-system, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; color:#1f2328; }
  h1 { margin-bottom: .25rem; }
  .muted { color: var(--muted); }
  .badge { display:inline-block; padding:.2rem .6rem; border-radius:999px; color:#fff; font-weight:600; background:${ok ? "var(--ok)" : "var(--ko)"}; }
  .meta { display:flex; gap:1rem; flex-wrap:wrap; align-items:center; color:var(--muted); }
  table { border-collapse: collapse; width:100%; margin: 1rem 0; }
  th, td { border-bottom:1px solid var(--line); padding:.5rem; text-align:left; vertical-align:top; }
  .num { text-align:right; white-space:nowrap; }
  .tag { font-size:.8em; color:var(--muted); }
  pre { background:#f6f8fa; padding:1rem; overflow:auto; border-radius:6px; }
  .bug { border:1px solid var(--line); border-radius:8px; padding:1rem; margin:1rem 0; }
  .bug img { max-width:100%; border:1px solid var(--line); border-radius:4px; }
  .sev { font-size:.75em; padding:.1rem .5rem; border-radius:4px; background:#eee; vertical-align:middle; }
  .sev-crítica, .sev-alta { background:#ffebe9; color:var(--ko); }
  blockquote { white-space: pre-wrap; border-left:3px solid var(--line); margin:0; padding-left:1rem; color:#444; }
</style>
</head>
<body>
<h1>Informe StoryTest AI</h1>
<div class="meta">
  <span class="badge">${passed}/${total} pasados</span>
  <a href="${esc(report.input.url)}">${esc(report.input.url)}</a>
  <span>${esc(report.startedAt)}</span>
  ${report.attempts ? `<span>${report.attempts.length} intento(s)</span>` : ""}
  ${cost}
</div>
<h2>Historia de usuario</h2>
<blockquote>${esc(report.input.story.trim())}</blockquote>
<h2>Resultados</h2>
<table><tr><th></th><th>Test</th><th class="num">Duración</th></tr>
${rows}
</table>
${coverage}
${bugs ? `<h2>Bugs encontrados</h2>${bugs}` : ""}
${failures ? `<h2>Fallos</h2>${failures}` : ""}
<p class="muted">Generado por <a href="https://github.com/nlarreadiaz/storytest-ai">StoryTest AI</a>.</p>
</body>
</html>
`;
}

/** Guarda report.md, report.html y report.json en runs/<runId>/. Devuelve la ruta del .md. */
export async function saveReport(runsDir: string, report: RunReport): Promise<string> {
  const runDir = path.resolve(runsDir, report.runId);
  await mkdir(runDir, { recursive: true });
  const mdPath = path.join(runDir, "report.md");
  await writeFile(mdPath, renderMarkdownReport(report, runDir), "utf8");
  await writeFile(path.join(runDir, "report.html"), renderHtmlReport(report, runDir), "utf8");
  await writeFile(path.join(runDir, "report.json"), JSON.stringify(report, null, 2), "utf8");
  return mdPath;
}
