import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AiError, EMBEDDING_DIMENSIONS, type EmbeddingModel } from "@/shared/application/ai-models";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { PostgresCatalogSearch } from "./catalog-search";
import { products } from "./schema";

const vector = [1, ...Array<number>(EMBEDDING_DIMENSIONS - 1).fill(0)];
const model: EmbeddingModel = { async embed() { return [vector]; } };
const unavailable: EmbeddingModel = { async embed() { throw new AiError("IA_SIN_CLAVE", "Sin clave."); } };
afterAll(closeDb);

describe("estrategias de búsqueda", () => {
  it("usa filtros y devuelve vacío cuando ninguna palabra coincide", async () => {
    const search = new PostgresCatalogSearch(getDb(), model, "filters");
    expect(await search.search({ text: "fn-ningun-producto" })).toEqual([]);
  });

  it.each(["semantic", "hybrid"] as const)("recupera por similitud sin romper precio, categoría ni stock (%s)", async (strategy) => {
    const db = getDb();
    const [sample] = await new PostgresCatalogSearch(db).search({});
    expect(sample).toBeDefined();
    const [record] = await db.select().from(products).where(eq(products.id, sample.id));
    await db.update(products).set({ embedding: vector }).where(eq(products.id, sample.id));
    try {
      const query = { text: "fn-ningun-producto", category: record.categoryId, maxPrice: Number(sample.currentPrice) };
      const search = new PostgresCatalogSearch(db, model, strategy);
      const found = await search.search(query);
      expect(found.map(({ id }) => id)).toContain(sample.id);
      expect(await search.search({ ...query, category: "ninguna" })).toEqual([]);
      expect(await search.search({ ...query, maxPrice: 0.01 })).toEqual([]);
      expect(found.every((product) => product.available > 0)).toBe(true);
    } finally {
      await db.update(products).set({ embedding: record.embedding }).where(eq(products.id, sample.id));
    }
  });

  it.each([-1, 0])("descarta resultados sin coincidencia textual y con similitud coseno %s", async (similarity) => {
    const db = getDb();
    const [sample] = await new PostgresCatalogSearch(db).search({});
    const [record] = await db.select().from(products).where(eq(products.id, sample.id));
    const unrelated = [similarity, 1 + similarity, ...vector.slice(2)];
    await db.update(products).set({ embedding: unrelated }).where(eq(products.id, sample.id));
    try {
      const search = new PostgresCatalogSearch(db, model, "hybrid");
      expect(await search.search({ text: "fn-ningun-producto", category: record.categoryId })).toEqual([]);
    } finally {
      await db.update(products).set({ embedding: record.embedding }).where(eq(products.id, sample.id));
    }
  });

  it("aplica restricciones duras a una búsqueda por ID", async () => {
    const db = getDb();
    const search = new PostgresCatalogSearch(db);
    const [sample] = await search.search({});
    const [record] = await db.select().from(products).where(eq(products.id, sample.id));
    const filters = { productId: sample.id, category: record.categoryId, brand: record.brandId };

    expect(await search.search(filters)).toEqual([sample]);
    expect(await search.search({ ...filters, category: "ninguna" })).toEqual([]);
    expect(await search.search({ ...filters, brand: "ninguna" })).toEqual([]);
    expect(await search.search({ ...filters, maxPrice: 0.01 })).toEqual([]);
  });

  it("mantiene el modo semántico cuando hay vectores elegibles sin similitud positiva", async () => {
    const db = getDb();
    const query = { text: "headphones" };
    const [sample] = await new PostgresCatalogSearch(db).search(query);
    const [record] = await db.select().from(products).where(eq(products.id, sample.id));
    await db.update(products).set({ embedding: [-1, ...vector.slice(1)] }).where(eq(products.id, sample.id));
    try {
      const filters = { ...query, category: record.categoryId, brand: record.brandId };
      expect(await new PostgresCatalogSearch(db).search(filters)).toContainEqual(sample);
      expect(await new PostgresCatalogSearch(db, model, "semantic").search(filters)).toEqual([]);
    } finally {
      await db.update(products).set({ embedding: record.embedding }).where(eq(products.id, sample.id));
    }
  });

  it("degrada a filtros cuando no hay embeddings para los productos elegibles", async () => {
    const db = getDb();
    const query = { text: "headphones" };
    const filtered = await new PostgresCatalogSearch(db, undefined, "filters").search(query);
    expect(filtered.length).toBeGreaterThan(0);
    expect(await new PostgresCatalogSearch(db, model, "hybrid").search(query)).toEqual(filtered);
    expect(await new PostgresCatalogSearch(db, unavailable, "semantic").search(query)).toEqual(filtered);
  });
});
