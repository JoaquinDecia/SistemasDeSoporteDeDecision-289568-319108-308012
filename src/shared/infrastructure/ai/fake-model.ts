import {
  EMBEDDING_DIMENSIONS,
  type StructuredChat,
  type ToolChatModel,
  type EmbeddingModel,
  type TranscriptionModel,
} from "@/shared/application/ai-models";

export class FakeAiModel implements ToolChatModel, EmbeddingModel, TranscriptionModel {
  constructor(
    private readonly reply = "Respuesta simulada",
    private readonly transcript = "Transcripción simulada",
    private readonly simulateTools?: (tools: StructuredChat<unknown>["tools"]) => Promise<unknown>,
  ) {}

  async chat(): Promise<string> {
    return this.reply;
  }

  async structuredChat<T>(options: StructuredChat<T>): Promise<T> {
    if (!this.simulateTools) throw new Error("Configurá el guion de conversación simulado.");
    return options.output.parse(await this.simulateTools(options.tools));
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
