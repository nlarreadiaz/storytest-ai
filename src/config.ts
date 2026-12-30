import "dotenv/config";
import { z } from "zod";

const RunnerSchema = z.object({
  STORYTEST_RUNS_DIR: z.string().default("runs"),
  STORYTEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  STORYTEST_MAX_FIXES: z.coerce.number().int().min(0).max(5).default(2),
  STORYTEST_VERBOSE: z.string().optional(),
});

const ConfigSchema = RunnerSchema.extend({
  ANTHROPIC_API_KEY: z
    .string({ error: "Falta ANTHROPIC_API_KEY en .env" })
    .min(1, "Falta ANTHROPIC_API_KEY en .env"),
  STORYTEST_MODEL: z.string().default("claude-sonnet-5-5"),
});

/** Ajustes para ejecutar tests (no necesitan la API). */
export type RunnerConfig = {
  runsDir: string;
  timeoutMs: number;
  /** Máximo de rondas de autocorrección. */
  maxFixes: number;
  /** Mostrar la salida completa de Playwright en la terminal. */
  verbose?: boolean;
};

export type Config = RunnerConfig & {
  apiKey: string;
  model: string;
};

const isTrue = (v: string | undefined) => v === "1" || v?.toLowerCase() === "true";

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  - ${i.message}`).join("\n");
}

/** Configuración completa (con API key). Falla pronto y con un mensaje claro. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Configuración no válida:\n${formatIssues(parsed.error)}`);
  }
  const c = parsed.data;
  return {
    apiKey: c.ANTHROPIC_API_KEY,
    model: c.STORYTEST_MODEL,
    runsDir: c.STORYTEST_RUNS_DIR,
    timeoutMs: c.STORYTEST_TIMEOUT_MS,
    maxFixes: c.STORYTEST_MAX_FIXES,
    verbose: isTrue(c.STORYTEST_VERBOSE),
  };
}

/** Configuración para comandos que no llaman a Claude (exec). */
export function loadRunnerConfig(env: NodeJS.ProcessEnv = process.env): RunnerConfig {
  const parsed = RunnerSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Configuración no válida:\n${formatIssues(parsed.error)}`);
  }
  const c = parsed.data;
  return {
    runsDir: c.STORYTEST_RUNS_DIR,
    timeoutMs: c.STORYTEST_TIMEOUT_MS,
    maxFixes: c.STORYTEST_MAX_FIXES,
    verbose: isTrue(c.STORYTEST_VERBOSE),
  };
}
