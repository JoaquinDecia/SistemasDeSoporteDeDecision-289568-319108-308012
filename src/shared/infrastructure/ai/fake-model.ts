import {
  EMBEDDING_DIMENSIONS,
  type ChatModel,
  type EmbeddingModel,
  type TranscriptionModel,
} from "@/shared/application/ai-models";

export class FakeAiModel implements ChatModel, EmbeddingModel, TranscriptionModel {
  constructor(
    private readonly reply = "Respuesta simulada",
    private readonly transcript = "Transcripción simulada",
  ) {}

  async chat(): Promise<string> {
    return this.reply;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      const index = Array.from(text).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % EMBEDDING_DIMENSIONS;
      return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, position) => position === index ? 1 : 0);
    });
  }

  async transcribe(): Promise<string> {
    return this.transcript;
  }
}
