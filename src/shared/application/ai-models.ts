export const EMBEDDING_DIMENSIONS = 768;

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export interface ChatModel {
  chat(messages: ChatMessage[]): Promise<string>;
}

export interface EmbeddingModel {
  embed(texts: string[], purpose: "document" | "query"): Promise<number[][]>;
}

export type AudioInput = {
  data: Uint8Array;
  mediaType: string;
};

export interface TranscriptionModel {
  transcribe(audio: AudioInput): Promise<string>;
}

export class AiError extends Error {
  constructor(
    readonly code: "IA_SIN_CLAVE" | "IA_CUOTA" | "IA_NO_DISPONIBLE",
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "AiError";
  }
}
