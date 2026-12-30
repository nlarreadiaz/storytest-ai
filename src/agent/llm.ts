import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Usage } from "../types.js";

/**
 * Capa fina sobre la API de Claude.
 *
 * Todas las llamadas del agente piden una respuesta ESTRUCTURADA: definimos
 * un esquema con zod, se lo pasamos a la API como JSON Schema (structured outputs)
 * y validamos lo que devuelve con el mismo esquema. Así no hay que buscar
 * bloques de código en texto libre ni fiarse de que el JSON venga bien.
 *
 * El resto del código depende de la interfaz `LlmClient`, no del SDK:
 * en los tests usamos `FakeLlm` y no se gasta ni un céntimo.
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

/** Implementación real con @anthropic-ai/sdk. */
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
      system: `${req.system}\n\nTarea: ${req.toolDescription}`,
      // Structured outputs: la API garantiza que la respuesta es JSON con este esquema.
      // (Los modelos actuales no admiten forzar una herramienta con tool_choice.)
      output_config: {
        format: { type: "json_schema", schema: toApiSchema(req.schema) },
      },
      messages: [{ role: "user", content: req.content.map(toAnthropicPart) }],
    });

    if (response.stop_reason === "max_tokens") {
      throw new Error(`La respuesta de ${req.toolName} se cortó por max_tokens`);
    }
    if (response.stop_reason === "refusal") {
      throw new Error(`Claude rechazó la petición ${req.toolName}`);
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
 * JSON Schema para la API a partir del esquema zod.
 * Quitamos restricciones que structured outputs no admite (longitudes, mínimos...):
 * esas las sigue comprobando zod al validar la respuesta.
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

/** Parsea el JSON de la respuesta (tolerando un bloque ```json por si acaso). */
export function parseJsonText(text: string, toolName: string): unknown {
  const fenced = text.match(/```(?:json)?\s*\n([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`La respuesta de ${toolName} no es JSON válido: ${raw.slice(0, 200)}`);
  }
}

function toAnthropicPart(part: ContentPart): Anthropic.ContentBlockParam {
  if (part.type === "text") return { type: "text", text: part.text };
  return {
    type: "image",
    source: { type: "base64", media_type: part.mediaType, data: part.base64 },
  };
}

/** Valida la respuesta con zod y da un error legible si no cumple el esquema. */
export function parseStructured<T extends z.ZodType>(
  schema: T,
  input: unknown,
  toolName: string,
): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`)
      .join("; ");
    throw new Error(`Respuesta de ${toolName} no válida: ${issues}`);
  }
  return parsed.data;
}

/**
 * LLM falso para tests: devuelve respuestas preparadas en orden y
 * guarda las peticiones para poder comprobar qué se le pidió.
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
    if (next === undefined) throw new Error("FakeLlm: no quedan respuestas preparadas");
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
