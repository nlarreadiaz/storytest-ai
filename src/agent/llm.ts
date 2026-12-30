import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Usage } from "../types.js";

/**
 * Capa fina sobre la API de Claude.
 *
 * Todas las llamadas del agente piden una respuesta ESTRUCTURADA: definimos
 * un esquema con zod, se lo damos a Claude como una "herramienta" obligatoria
 * (tool use) y validamos lo que devuelve con el mismo esquema. Así no hay que
 * buscar bloques de código en texto libre ni fiarse de que el JSON venga bien.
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
    const { $schema: _ignored, ...inputSchema } = z.toJSONSchema(req.schema) as Record<
      string,
      unknown
    >;

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: req.maxTokens ?? 8192,
      system: req.system,
      tools: [
        {
          name: req.toolName,
          description: req.toolDescription,
          input_schema: inputSchema as Anthropic.Tool.InputSchema,
        },
      ],
      // Obligamos a Claude a responder llamando a esta herramienta.
      tool_choice: { type: "tool", name: req.toolName },
      messages: [{ role: "user", content: req.content.map(toAnthropicPart) }],
    });

    const toolUse = response.content.find((b) => b.type === "tool_use");
    if (!toolUse || toolUse.type !== "tool_use") {
      throw new Error(`Claude no devolvió una llamada a ${req.toolName}`);
    }

    return {
      data: parseStructured(req.schema, toolUse.input, req.toolName),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    };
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
