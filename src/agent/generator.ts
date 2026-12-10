import type { Config } from "../config.js";
import type { GeneratedTest, PageSnapshot } from "../types.js";

/**
 * Paso 2: pedir a Claude que escriba el test.
 *
 * Objetivo (Día 2 del ROADMAP):
 *  - Crear el cliente: `new Anthropic({ apiKey: config.apiKey })` (paquete @anthropic-ai/sdk).
 *  - Llamar a `client.messages.create({ model, max_tokens, system: GENERATOR_SYSTEM_PROMPT, messages })`
 *    con `buildGeneratorUserPrompt(story, snapshotToPrompt(snapshot))`.
 *  - Sacar el código con `extractCodeBlock` (ya implementado abajo).
 *  - Devolver `{ fileName: "story.spec.ts", code }`.
 */
export async function generateTest(
  _config: Config,
  _story: string,
  _snapshot: PageSnapshot,
): Promise<GeneratedTest> {
  // TODO(día 2): llamada a la API de Claude
  throw new Error("generateTest aún no implementado");
}

/** Extrae el primer bloque ```ts / ```typescript de la respuesta del modelo. */
export function extractCodeBlock(text: string): string {
  const match = text.match(/```(?:ts|typescript)?\s*\n([\s\S]*?)```/);
  if (!match) {
    throw new Error("La respuesta del modelo no contiene un bloque de código");
  }
  return match[1].trim();
}
