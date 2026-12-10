import type { RunReport } from "../types.js";

const ICON: Record<string, string> = {
  passed: "✅",
  failed: "❌",
  skipped: "⏭️",
  timedOut: "⏱️",
};

/** Paso 4: informe en Markdown. Versión básica funcional; se amplía en el Día 4. */
export function renderMarkdownReport(report: RunReport): string {
  const total = report.results.length;
  const passed = report.results.filter((r) => r.status === "passed").length;

  const rows = report.results.map(
    (r) => `| ${ICON[r.status] ?? "?"} | ${r.title} | ${r.durationMs} ms |`,
  );

  const failures = report.results
    .filter((r) => r.status !== "passed" && r.error)
    .map((r) => `### ${r.title}\n\n\`\`\`\n${r.error}\n\`\`\``);

  return [
    `# Informe StoryTest AI — ${report.runId}`,
    "",
    `- **URL:** ${report.input.url}`,
    `- **Fecha:** ${report.startedAt}`,
    `- **Resultado:** ${passed}/${total} tests pasados`,
    "",
    "## Historia de usuario",
    "",
    report.input.story,
    "",
    "## Resultados",
    "",
    "| Estado | Test | Duración |",
    "|---|---|---|",
    ...rows,
    ...(failures.length ? ["", "## Fallos", "", ...failures] : []),
    "",
  ].join("\n");
}
