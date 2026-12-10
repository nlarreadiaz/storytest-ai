import type { Config } from "../config.js";
import type { GeneratedTest, TestResult } from "../types.js";

/**
 * Paso 3: ejecutar el test generado.
 *
 * Objetivo (Día 3 del ROADMAP):
 *  - Escribir el código en `runs/<runId>/tests/<fileName>`.
 *  - Ejecutar `npx playwright test <ruta> --reporter=json` con `child_process.spawn`,
 *    con `screenshot: "only-on-failure"` (vía playwright.config o flags).
 *  - Parsear el JSON del reporter y mapearlo a `TestResult[]`.
 *  - Ojo: el código viene de una IA. Ejecútalo solo contra webs de prueba
 *    y, más adelante, dentro de Docker (semana 3).
 */
export async function runGeneratedTest(
  _config: Config,
  _runId: string,
  _test: GeneratedTest,
): Promise<TestResult[]> {
  // TODO(día 3): ejecutar Playwright y parsear resultados
  throw new Error("runGeneratedTest aún no implementado");
}
