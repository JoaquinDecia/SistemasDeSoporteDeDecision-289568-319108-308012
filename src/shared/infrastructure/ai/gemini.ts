import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { APICallError, embedMany, generateText } from "ai";
import {
  AiError,
  EMBEDDING_DIMENSIONS,
  type AudioInput,
  type ChatMessage,
  type ChatModel,
  type EmbeddingModel,
  type TranscriptionModel,
} from "@/shared/application/ai-models";

const CHAT_MODEL = "gemini-3.1-flash-lite";
const EMBEDDING_MODEL = "gemini-embedding-001";
const REQUEST_TIMEOUT_MS = 30_000;

export class GeminiModel implements ChatModel, EmbeddingModel, TranscriptionModel {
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
            { type: "text", text: "Transcribí literalmente este audio en su idioma. Devolvé solo la transcripción." },
            { type: "file", data: audio.data, mediaType: audio.mediaType },
          ],
        }],
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return text.trim();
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
