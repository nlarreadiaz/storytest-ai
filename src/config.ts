import "dotenv/config";
import { z } from "zod";
import { type Lang, parseLang } from "./i18n.js";

const RunnerSchema = z.object({
  STORYTEST_RUNS_DIR: z.string().default("runs"),
  STORYTEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  STORYTEST_MAX_FIXES: z.coerce.number().int().min(0).max(5).default(2),
  STORYTEST_VERBOSE: z.string().optional(),
  STORYTEST_LANG: z.string().optional(),
});

const ConfigSchema = RunnerSchema.extend({
  ANTHROPIC_API_KEY: z
    .string({ error: "Missing ANTHROPIC_API_KEY in .env" })
    .min(1, "Missing ANTHROPIC_API_KEY in .env"),
  STORYTEST_MODEL: z.string().default("claude-sonnet-5-5"),
});

/** Settings to run tests (no API needed). */
export type RunnerConfig = {
  runsDir: string;
  timeoutMs: number;
  /** Maximum self-correction rounds. */
  maxFixes: number;
  /** Show Playwright's full output in the terminal. */
  verbose?: boolean;
  /** Language of the CLI, the report and the content Claude writes. */
  lang?: Lang;
};

export type Config = RunnerConfig & {
  apiKey: string;
  model: string;
};

const isTrue = (v: string | undefined) => v === "1" || v?.toLowerCase() === "true";

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  - ${i.message}`).join("\n");
}

function runnerFrom(c: z.infer<typeof RunnerSchema>): RunnerConfig {
  return {
    runsDir: c.STORYTEST_RUNS_DIR,
    timeoutMs: c.STORYTEST_TIMEOUT_MS,
    maxFixes: c.STORYTEST_MAX_FIXES,
    verbose: isTrue(c.STORYTEST_VERBOSE),
    lang: parseLang(c.STORYTEST_LANG),
  };
}

/** Full configuration (with API key). Fails early with a clear message. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${formatIssues(parsed.error)}`);
  }
  const c = parsed.data;
  return { ...runnerFrom(c), apiKey: c.ANTHROPIC_API_KEY, model: c.STORYTEST_MODEL };
}

/** Configuration for commands that do not call Claude (exec). */
export function loadRunnerConfig(env: NodeJS.ProcessEnv = process.env): RunnerConfig {
  const parsed = RunnerSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${formatIssues(parsed.error)}`);
  }
  return runnerFrom(parsed.data);
}
