import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { APICallError, dynamicTool, embedMany, generateText, isStepCount, Output, streamText } from "ai";
import {
  AiError,
  EMBEDDING_DIMENSIONS,
  type AudioInput,
  type ChatMessage,
  type StructuredChat,
  type ToolChatModel,
  type EmbeddingModel,
  type TranscriptionModel,
} from "@/shared/application/ai-models";

const CHAT_MODEL = "gemini-3.5-flash-lite";
const EMBEDDING_MODEL = "gemini-embedding-001";
const REQUEST_TIMEOUT_MS = 30_000;

export class GeminiModel implements ToolChatModel, EmbeddingModel, TranscriptionModel {
  constructor(
    private readonly apiKey = process.env.GEMINI_API_KEY,
    private readonly request?: typeof fetch,
  ) {}

  chat(messages: ChatMessage[]): Promise<string> {
    return this.call(async (google) => {
      const { text } = await generateText({
        model: google(CHAT_MODEL),
        messages,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return text;
    });
  }

  structuredChat<T>(options: StructuredChat<T>): Promise<T> {
    const entries = Object.entries(options.tools);
    return this.call(async (google) => {
      const settings = {
        model: google(CHAT_MODEL),
        system: options.system,
        messages: options.messages,
        tools: Object.fromEntries(entries.map(([name, spec]) => [
          name, dynamicTool({
            description: spec.description,
            inputSchema: spec.inputSchema,
            execute: spec.execute,
          }),
        ])),
        output: Output.object({ schema: options.output }),
        stopWhen: isStepCount(entries.length + 2),
        prepareStep: ({ steps }: { steps: readonly { toolCalls: readonly { toolName: string }[] }[] }) => {
          const usedTools = new Set(steps.flatMap((step) => step.toolCalls.map((call) => call.toolName)));
          const activeTools = entries
            .filter(([name, { after }]) => !usedTools.has(name) && (!after || usedTools.has(after)))
            .map(([name]) => name);
          const required = entries.find(([name, spec]) => activeTools.includes(name) && spec.required?.())?.[0];
          const toolChoice = required
            ? { type: "tool" as const, toolName: required }
            : activeTools.length > 0 ? "auto" as const : "none" as const;
          return { activeTools, toolChoice };
        },
        providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
        maxRetries: 0,
        abortSignal: options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
          : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      };
      if (!options.stream) return (await generateText(settings)).output;
      const result = streamText(settings);
      for await (const part of result.fullStream) {
        if (part.type === "error") throw part.error;
      }
      return await result.output;
    });
  }

  async embed(texts: string[], purpose: "document" | "query"): Promise<number[][]> {
    if (texts.length === 0) return [];
    return this.call(async (google) => {
      const { embeddings } = await embedMany({
        model: google.embedding(EMBEDDING_MODEL),
        values: texts,
        providerOptions: {
          google: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
            taskType: purpose === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
          },
        },
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (embeddings.length !== texts.length || embeddings.some(
        (vector) => vector.length !== EMBEDDING_DIMENSIONS || !vector.every(Number.isFinite),
      )) {
        throw new AiError("IA_NO_DISPONIBLE", "Gemini devolvió embeddings con un formato inválido.");
      }
      return embeddings;
    });
  }

  transcribe(audio: AudioInput): Promise<string> {
    return this.call(async (google) => {
      const { text } = await generateText({
        model: google(CHAT_MODEL),
        messages: [{
          role: "user",
          content: [
            { type: "text", text: "Transcribí literalmente este audio en su idioma. Devolvé solo la transcripción. Si no hay voz inteligible, devolvé exactamente [SIN_VOZ]." },
            { type: "file", data: audio.data, mediaType: audio.mediaType },
          ],
        }],
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const transcript = text.trim();
      return transcript === "[SIN_VOZ]" ? "" : transcript;
    });
  }

  private async call<T>(operation: (google: ReturnType<typeof createGoogleGenerativeAI>) => Promise<T>): Promise<T> {
    if (!this.apiKey?.trim()) {
      throw new AiError("IA_SIN_CLAVE", "Configurá GEMINI_API_KEY para usar Gemini.");
    }

    try {
      return await operation(createGoogleGenerativeAI({ apiKey: this.apiKey.trim(), fetch: this.request }));
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (APICallError.isInstance(error) && error.statusCode === 429) {
        const retryAfter = error.responseHeaders?.["retry-after"];
        const seconds = retryAfter === undefined ? NaN : Number(retryAfter);
        const milliseconds = Number.isFinite(seconds)
          ? seconds * 1000
          : Date.parse(retryAfter ?? "") - Date.now();
        throw new AiError(
          "IA_CUOTA",
          "Gemini alcanzó su límite de cuota. Probá de nuevo más tarde.",
          Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : undefined,
        );
      }
      throw new AiError("IA_NO_DISPONIBLE", "Gemini no está disponible en este momento.");
    }
  }
}
