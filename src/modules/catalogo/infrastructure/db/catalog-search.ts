import { and, asc, cosineDistance, eq, isNotNull, lt, sql } from "drizzle-orm";
import type { CatalogSearch, ProductFilters } from "@/modules/catalogo/application/search-products";
import { productAvailability } from "@/modules/ventas/infrastructure/db/schema";
import { AiError, EMBEDDING_DIMENSIONS, type EmbeddingModel } from "@/shared/application/ai-models";
import type { Database } from "@/shared/infrastructure/db/client";
import { catalogText } from "./catalog-text";
import { purchasableProducts } from "./purchasable-products";
import { brands, categories, prices, products } from "./schema";

type SearchStrategy = "filters" | "semantic" | "hybrid";
const LIMIT = 8;

export class PostgresCatalogSearch implements CatalogSearch {
  constructor(
    private readonly db: Database,
    private readonly embeddings?: EmbeddingModel,
    private readonly strategy: SearchStrategy = "filters",
  ) {}

  async search(filters: ProductFilters) {
    const text = filters.text?.trim();
    const lexical = catalogText(text);
    const hardFilters = purchasableProducts(filters);
    const base = () => this.db.select({
      id: products.id,
      name: products.name,
      currentPrice: prices.currentPrice,
      currency: prices.currency,
      available: productAvailability.availableQty,
    }).from(products)
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(prices, eq(prices.productId, products.id))
      .innerJoin(productAvailability, eq(productAvailability.productId, products.id));

    const fallback = () => base().where(and(hardFilters, lexical))
      .orderBy(asc(prices.currentPrice), asc(products.id)).limit(LIMIT);
    if (!text || !this.embeddings || this.strategy === "filters") return fallback();

    let vector: number[] | undefined;
    try {
      [vector] = await this.embeddings.embed([text], "query");
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      return fallback();
    }
    if (!vector || vector.length !== EMBEDDING_DIMENSIONS || !vector.every(Number.isFinite) ||
      !vector.some((value) => value !== 0)) return fallback();

    const distance = cosineDistance(products.embedding, vector);
    const rank = this.strategy === "hybrid" && lexical
      ? sql<number>`(${distance}) - CASE WHEN ${lexical} THEN 0.25 ELSE 0 END`
      : distance;
    // La distancia coseno es 1 menos la similitud. Solo aceptamos similitud positiva.
    const semantic = await base().where(and(hardFilters, lt(distance, 1)))
      .orderBy(asc(rank), asc(prices.currentPrice), asc(products.id)).limit(LIMIT);
    if (this.strategy === "semantic") {
      if (semantic.length > 0) return semantic;
      const [withEmbedding] = await base().where(and(hardFilters, isNotNull(products.embedding))).limit(1);
      return withEmbedding ? [] : fallback();
    }
    if (semantic.length === LIMIT) return semantic;

    const ids = new Set(semantic.map(({ id }) => id));
    const lexicalResults = await fallback();
    return [...semantic, ...lexicalResults.filter(({ id }) => !ids.has(id))].slice(0, LIMIT);
  }
}
