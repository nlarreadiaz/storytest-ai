/**
 * Prompts del agente. Tenerlos juntos y versionados en git permite comparar
 * resultados cuando los cambias (buen tema para entrevistas).
 */

const PLAYWRIGHT_RULES = `Reglas para el código:
- Empieza con \`import { test, expect } from "@playwright/test";\`
- Un \`test()\` por criterio de aceptación, con títulos en español, descriptivos y únicos.
- Cada test navega a la URL con \`page.goto(...)\` (puedes usar \`test.beforeEach\`).
- Usa SOLO los locators del resumen de la página. Si un elemento aparece tras navegar
  (otra pantalla), usa getByRole/getByText con el texto que diga la historia.
- Formas válidas de los locators del resumen:
  [data-test="x"] -> page.locator('[data-test="x"]')
  #id             -> page.locator('#id')
  getByRole(...)  -> page.getByRole(...)
  getByPlaceholder(...) -> page.getByPlaceholder(...)
- Nada de \`waitForTimeout\`; usa las esperas automáticas de expect().
- Incluye al menos un caso negativo si la historia lo permite.
- No inventes datos: usa los valores que dé la historia.`;

export const GENERATOR_SYSTEM_PROMPT = `Eres un ingeniero de QA senior experto en Playwright y TypeScript.
Recibirás una historia de usuario y un resumen de los elementos interactivos de una página.
Escribe UN archivo de test de Playwright que verifique los criterios de aceptación.
Responde solo con el JSON pedido (campos "coverage" y "code").

${PLAYWRIGHT_RULES}

En "coverage" indica, para cada criterio de aceptación, el título exacto del test que lo cubre.`;

export function buildGeneratorUserPrompt(story: string, pageContext: string): string {
  return `## Historia de usuario\n${story.trim()}\n\n## Página\n${pageContext}`;
}

export const FIXER_SYSTEM_PROMPT = `Eres un ingeniero de QA senior experto en Playwright y TypeScript.
Un test generado automáticamente ha fallado por un problema DEL TEST (no compila,
un locator no existe, un selector ambiguo...), no por un bug de la aplicación.
Corrige el código y responde solo con el JSON pedido (campos "coverage" y "code").

${PLAYWRIGHT_RULES}

Importante:
- Mantén los mismos títulos de test si siguen siendo válidos.
- No cambies lo que se comprueba para que "pase": si un criterio no se cumple
  en la app, eso es un bug y el test debe seguir fallando.`;

export function buildFixerUserPrompt(args: {
  story: string;
  pageContext: string;
  code: string;
  failures: { title: string; error: string }[];
}): string {
  const failures = args.failures
    .map((f) => `### ${f.title}\n\`\`\`\n${truncate(f.error, 2000)}\n\`\`\``)
    .join("\n\n");
  return [
    `## Historia de usuario\n${args.story.trim()}`,
    `## Página\n${args.pageContext}`,
    `## Código actual\n\`\`\`ts\n${args.code}\n\`\`\``,
    `## Errores del test\n${failures}`,
  ].join("\n\n");
}

export const BUG_REPORT_SYSTEM_PROMPT = `Eres un QA senior que redacta bug reports claros y accionables.
Un test automatizado y válido ha fallado: la aplicación no cumple lo esperado.
Con la historia de usuario, el código del test, el error y la captura de pantalla
del momento del fallo, redacta un bug report en español y responde solo con el
JSON pedido.

- Título: corto y concreto (qué falla y dónde), sin "Bug:" delante.
- Pasos: acciones de usuario, no código. Incluye los datos usados.
- Resultado esperado vs. obtenido: describe lo que se ve en la captura.
- Severidad: crítica (bloquea un flujo principal), alta, media o baja.
- No inventes nada que no se vea en la captura, el error o la historia.`;

export function buildBugReportUserPrompt(args: {
  story: string;
  url: string;
  testTitle: string;
  code: string;
  error: string;
}): string {
  return [
    `## URL\n${args.url}`,
    `## Historia de usuario\n${args.story.trim()}`,
    `## Test que falla\n${args.testTitle}`,
    `## Código del test\n\`\`\`ts\n${args.code}\n\`\`\``,
    `## Error\n\`\`\`\n${truncate(args.error, 2000)}\n\`\`\``,
    "La captura adjunta muestra la pantalla en el momento del fallo.",
  ].join("\n\n");
}

/** Recorta textos largos para no gastar tokens de más. */
export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n… (recortado)`;
}
