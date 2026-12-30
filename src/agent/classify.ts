import type { FailureKind, TestResult } from "../types.js";

/**
 * ¿El fallo es culpa del test o de la aplicación?
 *
 * Es una heurística sobre el mensaje de error de Playwright:
 *  - test-error: el código no se puede cargar, un selector es inválido o ambiguo,
 *    o una ACCIÓN (click, fill...) no encuentra su elemento. Eso suele significar
 *    que Claude se equivocó de locator, así que vale la pena pedirle que lo corrija.
 *  - app-bug: el test se ejecutó y una COMPROBACIÓN (expect) no se cumplió.
 *    El test es válido y la app no hace lo que dice la historia.
 *
 * Límite conocido: si un botón que la historia exige no existe en la app,
 * la acción falla y se clasifica como test-error. Tras agotar los reintentos
 * queda marcado como "test-error sin resolver" en el informe para revisarlo a mano.
 */
const TEST_ERROR_PATTERNS: RegExp[] = [
  /no se pudo cargar/i,
  /SyntaxError|TransformError|Unexpected token/i,
  /ReferenceError|is not defined/i,
  /TypeError|is not a function/i,
  /Cannot find module/i,
  /strict mode violation/i,
  /Unknown engine|Unexpected token .* while parsing selector|is not a valid selector/i,
  // Acciones que no encuentran su elemento: locator.click: Timeout 30000ms exceeded
  /locator\.(click|fill|check|uncheck|selectOption|press|type|hover|dblclick|setInputFiles)\b[^\n]*Timeout/i,
  /page\.(click|fill|check|selectOption|press|type|hover)\b[^\n]*Timeout/i,
];

export function classifyFailure(error: string | undefined): FailureKind {
  if (!error) return "test-error";
  return TEST_ERROR_PATTERNS.some((re) => re.test(error)) ? "test-error" : "app-bug";
}

/** Devuelve los resultados con `failureKind` rellenado en los que no pasaron. */
export function classifyResults(results: TestResult[]): TestResult[] {
  return results.map((r) =>
    r.status === "passed" || r.status === "skipped"
      ? r
      : { ...r, failureKind: classifyFailure(r.error) },
  );
}
