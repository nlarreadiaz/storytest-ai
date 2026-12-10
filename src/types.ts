/**
 * Tipos compartidos por todo el pipeline:
 *   explorar página -> generar tests -> ejecutar -> informe
 */

/** Entrada del usuario: qué página probar y qué debe cumplir. */
export interface StoryInput {
  url: string;
  /** Historia de usuario en texto libre, idealmente con criterios de aceptación. */
  story: string;
}

/** Elemento interactivo detectado en la página (botón, input, enlace...). */
export interface PageElement {
  role: string;
  name: string;
  /** Selector recomendado para Playwright (getByRole, getByLabel, getByTestId...). */
  locator: string;
}

/** Resumen de la página que se envía a Claude como contexto. */
export interface PageSnapshot {
  url: string;
  title: string;
  elements: PageElement[];
}

export interface GeneratedTest {
  fileName: string;
  code: string;
  /** Tokens consumidos en la llamada (para medir coste). */
  usage?: { inputTokens: number; outputTokens: number };
}

export type TestStatus = "passed" | "failed" | "skipped" | "timedOut";

export interface TestResult {
  title: string;
  status: TestStatus;
  durationMs: number;
  error?: string;
  /** Ruta a la captura si el test falló. */
  screenshotPath?: string;
}

export interface RunReport {
  runId: string;
  input: StoryInput;
  startedAt: string;
  results: TestResult[];
}
