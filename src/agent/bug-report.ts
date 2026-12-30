import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { BugReport, TestResult, Usage } from "../types.js";
import type { ContentPart, LlmClient } from "./llm.js";
import { BUG_REPORT_SYSTEM_PROMPT, buildBugReportUserPrompt } from "./prompts.js";

export const BugReportSchema = z.object({
  title: z.string().min(1).describe("Título corto y concreto del bug"),
  severity: z.enum(["crítica", "alta", "media", "baja"]),
  stepsToReproduce: z.array(z.string()).min(1).describe("Pasos de usuario numerables"),
  expected: z.string().describe("Resultado esperado según la historia"),
  actual: z.string().describe("Resultado obtenido, según la captura y el error"),
  notes: z.string().optional().describe("Datos útiles extra (navegador, datos de prueba...)"),
});

/**
 * Semana 3: convierte un test fallido (bug de la app) en un bug report.
 * Le pasamos a Claude el error, el código y la CAPTURA del fallo (visión).
 */
export async function writeBugReport(
  llm: LlmClient,
  args: { story: string; url: string; code: string; failure: TestResult },
): Promise<{ bug: BugReport; usage: Usage }> {
  const content: ContentPart[] = [
    {
      type: "text",
      text: buildBugReportUserPrompt({
        story: args.story,
        url: args.url,
        testTitle: args.failure.title,
        code: args.code,
        error: args.failure.error ?? "(sin mensaje)",
      }),
    },
  ];

  if (args.failure.screenshotPath) {
    try {
      const png = await readFile(args.failure.screenshotPath);
      content.push({ type: "image", mediaType: "image/png", base64: png.toString("base64") });
    } catch {
      // Sin captura también se puede redactar el report, solo con el error.
    }
  }

  const { data, usage } = await llm.structured({
    system: BUG_REPORT_SYSTEM_PROMPT,
    content,
    toolName: "write_bug_report",
    toolDescription: "Entrega el bug report estructurado.",
    schema: BugReportSchema,
    maxTokens: 2048,
  });

  return {
    bug: { ...data, testTitle: args.failure.title, screenshotPath: args.failure.screenshotPath },
    usage,
  };
}

/** Bug report en Markdown (para el informe y para el cuerpo del issue). */
export function renderBugMarkdown(bug: BugReport, screenshotRef?: string): string {
  return [
    `**Severidad:** ${bug.severity}`,
    `**Test:** ${bug.testTitle}`,
    "",
    "**Pasos para reproducir**",
    ...bug.stepsToReproduce.map((s, i) => `${i + 1}. ${s}`),
    "",
    `**Resultado esperado:** ${bug.expected}`,
    "",
    `**Resultado obtenido:** ${bug.actual}`,
    ...(bug.notes ? ["", `**Notas:** ${bug.notes}`] : []),
    ...(screenshotRef ? ["", `![captura del fallo](${screenshotRef})`] : []),
  ].join("\n");
}
