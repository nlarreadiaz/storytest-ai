import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Lang } from "../i18n.js";
import type { GeneratedTest, PageSnapshot, TestResult } from "../types.js";
import { snapshotToPrompt } from "./explorer.js";
import type { LlmClient } from "./llm.js";
import {
  buildFixerUserPrompt,
  buildGeneratorUserPrompt,
  fixerSystemPrompt,
  generatorSystemPrompt,
} from "./prompts.js";

export const TEST_FILE_NAME = "story.spec.ts";

/** What Claude must return: the code and which criterion each test covers. */
export const WriteTestSchema = z.object({
  coverage: z
    .array(
      z.object({
        criterion: z.string().describe("Acceptance criterion, summarized"),
        testTitle: z.string().describe("Exact title of the test that covers it"),
      }),
    )
    .describe("One item per acceptance criterion"),
  code: z
    .string()
    .min(1)
    .describe("Full content of the .spec.ts file, without markdown fences"),
});

const WRITE_TEST_TOOL = {
  toolName: "write_test",
  toolDescription: "Return the Playwright test file and its criteria coverage.",
  schema: WriteTestSchema,
} as const;

/** Step 2: ask Claude to write the test. */
export async function generateTest(
  llm: LlmClient,
  story: string,
  snapshot: PageSnapshot,
  lang: Lang = "en",
): Promise<GeneratedTest> {
  const { data, usage } = await llm.structured({
    ...WRITE_TEST_TOOL,
    system: generatorSystemPrompt(lang),
    content: [{ type: "text", text: buildGeneratorUserPrompt(story, snapshotToPrompt(snapshot)) }],
  });
  return { fileName: TEST_FILE_NAME, code: cleanCode(data.code), coverage: data.coverage, usage };
}

/** Self-correction: send the code and the test errors back so Claude fixes it. */
export async function fixTest(
  llm: LlmClient,
  story: string,
  snapshot: PageSnapshot,
  previous: GeneratedTest,
  failures: TestResult[],
  lang: Lang = "en",
): Promise<GeneratedTest> {
  const { data, usage } = await llm.structured({
    ...WRITE_TEST_TOOL,
    system: fixerSystemPrompt(lang),
    content: [
      {
        type: "text",
        text: buildFixerUserPrompt({
          story,
          pageContext: snapshotToPrompt(snapshot),
          code: previous.code,
          failures: failures.map((f) => ({ title: f.title, error: f.error ?? "(no message)" })),
        }),
      },
    ],
  });
  return { fileName: previous.fileName, code: cleanCode(data.code), coverage: data.coverage, usage };
}

/**
 * In case the model wraps the code in ```ts even though we ask it not to:
 * if there is a code block, keep its content.
 */
export function cleanCode(code: string): string {
  const match = code.match(/```(?:ts|typescript)?\s*\n([\s\S]*?)```/);
  return (match ? match[1] : code).trim();
}

/** Extracts the first ```ts / ```typescript block from a text. */
export function extractCodeBlock(text: string): string {
  const match = text.match(/```(?:ts|typescript)?\s*\n([\s\S]*?)```/);
  if (!match) {
    throw new Error("The model response does not contain a code block");
  }
  return match[1].trim();
}

/** Saves the test to runs/<runId>/tests/<fileName> and returns the path. */
export async function saveGeneratedTest(
  runsDir: string,
  runId: string,
  test: GeneratedTest,
): Promise<string> {
  const dir = path.join(runsDir, runId, "tests");
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, test.fileName);
  await writeFile(filePath, test.code + "\n", "utf8");
  return filePath;
}
