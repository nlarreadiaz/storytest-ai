/**
 * Tipos compartidos por todo el pipeline:
 *   explorar página -> generar test -> ejecutar -> (corregir) -> bug reports -> informe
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
  /** Selector recomendado para Playwright (getByRole, data-test, #id...). */
  locator: string;
}

/** Resumen de la página que se envía a Claude como contexto. */
export interface PageSnapshot {
  url: string;
  title: string;
  elements: PageElement[];
}

/** Tokens consumidos (para medir coste). */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/** Qué criterio de aceptación cubre cada test (lo declara Claude). */
export interface CoverageItem {
  criterion: string;
  testTitle: string;
}

/** Un archivo .spec.ts generado por la IA. */
export interface GeneratedTest {
  fileName: string;
  code: string;
  coverage?: CoverageItem[];
  usage?: Usage;
}

export type TestStatus = "passed" | "failed" | "skipped" | "timedOut";

/**
 * Por qué falló un test:
 *  - test-error: el test está mal (no compila, locator inexistente...). Se intenta corregir.
 *  - app-bug:    el test es válido y la app no cumple lo esperado. Se genera un bug report.
 */
export type FailureKind = "test-error" | "app-bug";

export interface TestResult {
  title: string;
  status: TestStatus;
  durationMs: number;
  error?: string;
  /** Ruta a la captura si el test falló. */
  screenshotPath?: string;
  failureKind?: FailureKind;
}

/** Un intento del bucle generar/corregir -> ejecutar. */
export interface Attempt {
  number: number;
  kind: "generate" | "fix";
  results: TestResult[];
}

export type Severity = "crítica" | "alta" | "media" | "baja";

export interface BugReport {
  testTitle: string;
  title: string;
  severity: Severity;
  stepsToReproduce: string[];
  expected: string;
  actual: string;
  notes?: string;
  screenshotPath?: string;
  /** URL del issue de GitHub, si se creó. */
  issueUrl?: string;
}

export interface RunReport {
  runId: string;
  input: StoryInput;
  startedAt: string;
  finishedAt?: string;
  /** Resultados del último intento. */
  results: TestResult[];
  attempts?: Attempt[];
  coverage?: CoverageItem[];
  bugs?: BugReport[];
  /** Modelo y tokens usados en total (si hubo llamadas a Claude). */
  model?: string;
  usage?: Usage;
}
