import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { Config } from "../config.js";
import type { GeneratedTest, PageSnapshot } from "../types.js";
import { snapshotToPrompt } from "./explorer.js";
import { GENERATOR_SYSTEM_PROMPT, buildGeneratorUserPrompt } from "./prompts.js";

/**
 * Paso 2 del pipeline: pedir a Claude que escriba el test de Playwright
 * a partir de la historia de usuario y del snapshot de la página.
 */
export async function generateTest(
  config: Config,
  story: string,
  snapshot: PageSnapshot,
): Promise<GeneratedTest> {
  const client = new Anthropic({ apiKey: config.apiKey });

  const response = await client.messages.create({
    model: config.model,
    max_tokens: 4096,
    system: GENERATOR_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: buildGeneratorUserPrompt(story, snapshotToPrompt(snapshot)),
      },
    ],
  });

  // La respuesta es una lista de bloques; nos quedamos con el texto.
  const text = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("\n");

  return {
    fileName: "story.spec.ts",
    code: extractCodeBlock(text),
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  };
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

/** Extrae el primer bloque ```ts / ```typescript de la respuesta del modelo. */
export function extractCodeBlock(text: string): string {
  const match = text.match(/```(?:ts|typescript)?\s*\n([\s\S]*?)```/);
  if (!match) {
    throw new Error("La respuesta del modelo no contiene un bloque de código");
  }
  return match[1].trim();
}