import { AiError, type EmbeddingModel } from "@/shared/application/ai-models";

const BATCH_SIZE = 32;
const MAX_RETRIES = 2;
const MAX_RETRY_WAIT_MS = 15_000;

type PendingEmbedding = { id: string; text: string };
type GeneratedEmbedding = { id: string; vector: number[] };

export function productEmbeddingText(product: {
  name: string;
  category: string;
  subcategory: string;
  shortDescription: string;
  description: string;
  recommendedFor: string[];
  keyFeatures: string[];
  notRecommendedFor: string[];
}): string {
  const lines = [
    product.name,
    `Categoría: ${product.category} / ${product.subcategory}`,
    product.shortDescription,
    product.description,
    `Recomendado para: ${product.recommendedFor.join("; ")}`,
    `Características: ${product.keyFeatures.join("; ")}`,
  ];
  if (product.notRecommendedFor.length > 0) {
    lines.push(`No recomendado para: ${product.notRecommendedFor.join("; ")}`);
  }
  return lines.join("\n");
}

export async function seedEmbeddings(
  pending: PendingEmbedding[],
  model: EmbeddingModel,
  save: (embeddings: GeneratedEmbedding[]) => Promise<void>,
  sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)),
): Promise<{ generated: number; warning?: string }> {
  let generated = 0;
  for (let offset = 0; offset < pending.length; offset += BATCH_SIZE) {
    const batch = pending.slice(offset, offset + BATCH_SIZE);
    const texts = batch.map(({ text }) => text);
    let vectors: number[][];
    try {
      vectors = await embedWithRetry(model, texts, sleep);
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      return { generated, warning: error.message };
    }
    await save(batch.map(({ id }, index) => ({ id, vector: vectors[index] })));
    generated += batch.length;
  }
  return { generated };
}

async function embedWithRetry(
  model: EmbeddingModel,
  texts: string[],
  sleep: (milliseconds: number) => Promise<void>,
): Promise<number[][]> {
  for (let retry = 0; ; retry += 1) {
    try {
      return await model.embed(texts, "document");
    } catch (error) {
      if (!(error instanceof AiError) || error.code !== "IA_CUOTA" || retry >= MAX_RETRIES) throw error;
      const milliseconds = error.retryAfterMs ?? 1000 * 2 ** retry;
      if (milliseconds > MAX_RETRY_WAIT_MS) throw error;
      await sleep(milliseconds);
    }
  }
}
