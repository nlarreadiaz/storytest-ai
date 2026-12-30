import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Usage } from "../types.js";

/**
 * Thin layer over the Claude API.
 *
 * Every call of the agent asks for a STRUCTURED response: we define a zod
 * schema, pass it to the API as JSON Schema (structured outputs) and validate
 * the answer with the same schema. No hunting for code blocks in free text,
 * no trusting that the JSON is well formed.
 *
 * The rest of the code depends on the `LlmClient` interface, not on the SDK:
 * unit tests use `FakeLlm` and do not spend a cent.
 */

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: "image/png" | "image/jpeg"; base64: string };

export interface StructuredRequest<T extends z.ZodType> {
  system: string;
  content: ContentPart[];
  toolName: string;
  toolDescription: string;
  schema: T;
  maxTokens?: number;
}

export interface StructuredResponse<T> {
  data: T;
  usage: Usage;
}

export interface LlmClient {
  readonly model: string;
  structured<T extends z.ZodType>(req: StructuredRequest<T>): Promise<StructuredResponse<z.infer<T>>>;
}

/** Real implementation with @anthropic-ai/sdk. */
export class AnthropicLlm implements LlmClient {
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    this.client = new Anthropic({ apiKey });
  }

  async structured<T extends z.ZodType>(
    req: StructuredRequest<T>,
  ): Promise<StructuredResponse<z.infer<T>>> {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: req.maxTokens ?? 8192,
      system: `${req.system}\n\nTask: ${req.toolDescription}`,
      // Structured outputs: the API guarantees the response is JSON with this schema.
      // (Current models do not support forcing a tool with tool_choice.)
      output_config: {
        format: { type: "json_schema", schema: toApiSchema(req.schema) },
      },
      messages: [{ role: "user", content: req.content.map(toAnthropicPart) }],
    });

    if (response.stop_reason === "max_tokens") {
      throw new Error(`The ${req.toolName} response was cut off by max_tokens`);
    }
    if (response.stop_reason === "refusal") {
      throw new Error(`Claude refused the ${req.toolName} request`);
    }

    const text = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();

    return {
      data: parseStructured(req.schema, parseJsonText(text, req.toolName), req.toolName),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    };
  }
}

/**
 * JSON Schema for the API from the zod schema.
 * Constraints that structured outputs does not support (lengths, minimums...)
 * are removed: zod still checks them when validating the response.
 */
const UNSUPPORTED_KEYS = new Set([
  "$schema",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "pattern",
  "format",
]);

export function toApiSchema(schema: z.ZodType): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node && typeof node === "object") {
      return Object.fromEntries(
        Object.entries(node)
          .filter(([k]) => !UNSUPPORTED_KEYS.has(k))
          .map(([k, v]) => [k, strip(v)]),
      );
    }
    return node;
  };
  return strip(z.toJSONSchema(schema)) as Record<string, unknown>;
}

/** Parses the response JSON (tolerating a ```json block, just in case). */
export function parseJsonText(text: string, toolName: string): unknown {
  const fenced = text.match(/```(?:json)?\s*\n([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`The ${toolName} response is not valid JSON: ${raw.slice(0, 200)}`);
  }
}

function toAnthropicPart(part: ContentPart): Anthropic.ContentBlockParam {
  if (part.type === "text") return { type: "text", text: part.text };
  return {
    type: "image",
    source: { type: "base64", media_type: part.mediaType, data: part.base64 },
  };
}

/** Validates the response with zod and gives a readable error if it does not match. */
export function parseStructured<T extends z.ZodType>(
  schema: T,
  input: unknown,
  toolName: string,
): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid ${toolName} response: ${issues}`);
  }
  return parsed.data;
}

/**
 * Fake LLM for tests: returns prepared responses in order and records
 * the requests so tests can check what was asked.
 */
export class FakeLlm implements LlmClient {
  readonly model = "fake-model";
  readonly requests: StructuredRequest<z.ZodType>[] = [];

  constructor(private readonly responses: unknown[]) {}

  async structured<T extends z.ZodType>(
    req: StructuredRequest<T>,
  ): Promise<StructuredResponse<z.infer<T>>> {
    this.requests.push(req);
    const next = this.responses.shift();
    if (next === undefined) throw new Error("FakeLlm: no prepared responses left");
    return {
      data: parseStructured(req.schema, next, req.toolName),
      usage: { inputTokens: 1000, outputTokens: 500 },
    };
  }
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
  };
}
