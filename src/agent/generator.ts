import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { GeneratedTest, PageSnapshot, TestResult } from "../types.js";
import { snapshotToPrompt } from "./explorer.js";
import type { LlmClient } from "./llm.js";
import {
  FIXER_SYSTEM_PROMPT,
  GENERATOR_SYSTEM_PROMPT,
  buildFixerUserPrompt,
  buildGeneratorUserPrompt,
} from "./prompts.js";

export const TEST_FILE_NAME = "story.spec.ts";

/** Lo que Claude tiene que devolver: el código y qué criterio cubre cada test. */
export const WriteTestSchema = z.object({
  coverage: z
    .array(
      z.object({
        criterion: z.string().describe("Criterio de aceptación, resumido"),
        testTitle: z.string().describe("Título exacto del test que lo cubre"),
      }),
    )
    .describe("Un elemento por criterio de aceptación"),
  code: z
    .string()
    .min(1)
    .describe("Contenido completo del archivo .spec.ts, sin bloques de markdown"),
});

const WRITE_TEST_TOOL = {
  toolName: "write_test",
  toolDescription: "Entrega el archivo de test de Playwright y su cobertura de criterios.",
  schema: WriteTestSchema,
} as const;

/** Paso 2: pedir a Claude que escriba el test. */
export async function generateTest(
  llm: LlmClient,
  story: string,
  snapshot: PageSnapshot,
): Promise<GeneratedTest> {
  const { data, usage } = await llm.structured({
    ...WRITE_TEST_TOOL,
    system: GENERATOR_SYSTEM_PROMPT,
    content: [{ type: "text", text: buildGeneratorUserPrompt(story, snapshotToPrompt(snapshot)) }],
  });
  return {
    fileName: TEST_FILE_NAME,
    code: cleanCode(data.code),
    coverage: data.coverage,
    usage,
  };
}

/** Autocorrección: reenviar el código y los errores del test para que lo arregle. */
export async function fixTest(
  llm: LlmClient,
  story: string,
  snapshot: PageSnapshot,
  previous: GeneratedTest,
  failures: TestResult[],
): Promise<GeneratedTest> {
  const { data, usage } = await llm.structured({
    ...WRITE_TEST_TOOL,
    system: FIXER_SYSTEM_PROMPT,
    content: [
      {
        type: "text",
        text: buildFixerUserPrompt({
          story,
          pageContext: snapshotToPrompt(snapshot),
          code: previous.code,
          failures: failures.map((f) => ({ title: f.title, error: f.error ?? "(sin mensaje)" })),
        }),
      },
    ],
  });
  return {
    fileName: previous.fileName,
    code: cleanCode(data.code),
    coverage: data.coverage,
    usage,
  };
}

/**
 * Por si el modelo envuelve el código en ```ts aunque le pidamos que no:
 * si hay un bloque de código, nos quedamos con su contenido.
 */
export function cleanCode(code: string): string {
  const match = code.match(/```(?:ts|typescript)?\s*\n([\s\S]*?)```/);
  return (match ? match[1] : code).trim();
}

/** Extrae el primer bloque ```ts / ```typescript de un texto. */
export function extractCodeBlock(text: string): string {
  const match = text.match(/```(?:ts|typescript)?\s*\n([\s\S]*?)```/);
  if (!match) {
    throw new Error("La respuesta del modelo no contiene un bloque de código");
  }
  return match[1].trim();
}

/** Guarda el test en runs/<runId>/tests/<fileName> y devuelve la ruta. */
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
