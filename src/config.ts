import "dotenv/config";
import { z } from "zod";

const ConfigSchema = z.object({
  ANTHROPIC_API_KEY: z
    .string({ error: "Falta ANTHROPIC_API_KEY en .env" })
    .min(1, "Falta ANTHROPIC_API_KEY en .env"),
  STORYTEST_MODEL: z.string().default("claude-sonnet-5-5"),
  STORYTEST_RUNS_DIR: z.string().default("runs"),
  STORYTEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
});

export type Config = {
  apiKey: string;
  model: string;
  runsDir: string;
  timeoutMs: number;
};

/** Lee y valida la configuración. Falla pronto y con un mensaje claro. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.message}`).join("\n");
    throw new Error(`Configuración no válida:\n${issues}`);
  }
  const c = parsed.data;
  return {
    apiKey: c.ANTHROPIC_API_KEY,
    model: c.STORYTEST_MODEL,
    runsDir: c.STORYTEST_RUNS_DIR,
    timeoutMs: c.STORYTEST_TIMEOUT_MS,
  };
}
