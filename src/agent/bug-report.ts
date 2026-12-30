import { readFile } from "node:fs/promises";
import { z } from "zod";
import { type Lang, t } from "../i18n.js";
import type { BugReport, TestResult, Usage } from "../types.js";
import type { ContentPart, LlmClient } from "./llm.js";
import { buildBugReportUserPrompt, bugReportSystemPrompt } from "./prompts.js";

export const BugReportSchema = z.object({
  title: z.string().min(1).describe("Short, specific bug title"),
  severity: z.enum(["critical", "high", "medium", "low"]),
  stepsToReproduce: z.array(z.string()).min(1).describe("User steps, in order"),
  expected: z.string().describe("Expected result according to the story"),
  actual: z.string().describe("Actual result, from the screenshot and the error"),
  notes: z.string().optional().describe("Useful extra data (test data, browser...)"),
});

/**
 * Turns a failed test (app bug) into a bug report.
 * Claude gets the error, the code and the SCREENSHOT of the failure (vision).
 */
export async function writeBugReport(
  llm: LlmClient,
  args: { story: string; url: string; code: string; failure: TestResult; lang?: Lang },
): Promise<{ bug: BugReport; usage: Usage }> {
  const content: ContentPart[] = [
    {
      type: "text",
      text: buildBugReportUserPrompt({
        story: args.story,
        url: args.url,
        testTitle: args.failure.title,
        code: args.code,
        error: args.failure.error ?? "(no message)",
      }),
    },
  ];

  if (args.failure.screenshotPath) {
    try {
      const png = await readFile(args.failure.screenshotPath);
      content.push({ type: "image", mediaType: "image/png", base64: png.toString("base64") });
    } catch {
      // Without a screenshot the report can still be written from the error alone.
    }
  }

  const { data, usage } = await llm.structured({
    system: bugReportSystemPrompt(args.lang),
    content,
    toolName: "write_bug_report",
    toolDescription: "Return the structured bug report.",
    schema: BugReportSchema,
    maxTokens: 2048,
  });

  return {
    bug: { ...data, testTitle: args.failure.title, screenshotPath: args.failure.screenshotPath },
    usage,
  };
}

/** Bug report in Markdown (for the report and the issue body). */
export function renderBugMarkdown(bug: BugReport, lang: Lang = "en", screenshotRef?: string): string {
  const m = t(lang);
  return [
    `**${m.severity}:** ${m.severityName[bug.severity]}`,
    `**${m.test}:** ${bug.testTitle}`,
    "",
    `**${m.stepsToReproduce}**`,
    ...bug.stepsToReproduce.map((s, i) => `${i + 1}. ${s}`),
    "",
    `**${m.expected}:** ${bug.expected}`,
    "",
    `**${m.actual}:** ${bug.actual}`,
    ...(bug.notes ? ["", `**${m.notes}:** ${bug.notes}`] : []),
    ...(screenshotRef ? ["", `![${m.screenshotAlt}](${screenshotRef})`] : []),
  ].join("\n");
}
