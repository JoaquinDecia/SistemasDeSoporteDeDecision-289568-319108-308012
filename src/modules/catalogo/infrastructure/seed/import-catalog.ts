import { eq, and, isNull, sql } from "drizzle-orm";
import { productEmbeddingText, seedEmbeddings } from "@/modules/catalogo/application/seed-embeddings";
import type { EmbeddingModel } from "@/shared/application/ai-models";
import type { Database } from "@/shared/infrastructure/db/client";
import { inventory, warehouses } from "@/modules/ventas/infrastructure/db/schema";
import { brands, categories, prices, productRelations, products, productSpecs, subcategories } from "../db/schema";
import { readDataset } from "./read-dataset";

export async function importCatalog(db: Database, datasetPath: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mercanova.catalog.import'))`);
    const [existing] = await tx.select({ id: products.id }).from(products).limit(1);
    if (existing) return 0;

    const data = await readDataset(datasetPath);
    await tx.insert(brands).values(data.brands);
    await tx.insert(categories).values(data.categories);
    await tx.insert(subcategories).values(data.subcategories);
    await tx.insert(warehouses).values(data.warehouses);
    await tx.insert(products).values(data.products);
    await tx.insert(productSpecs).values(data.specs);
    await tx.insert(prices).values(data.prices);
    await tx.insert(inventory).values(data.inventory);
    await tx.insert(productRelations).values(data.relations);

    return data.products.length;
  });
}

export async function completeCatalogEmbeddings(db: Database, model: EmbeddingModel) {
  const pending = await db.select({
    id: products.id,
    name: products.name,
    category: categories.name,
    subcategory: subcategories.name,
    shortDescription: products.shortDescription,
    description: products.description,
    recommendedFor: products.recommendedFor,
    keyFeatures: products.keyFeatures,
    notRecommendedFor: products.notRecommendedFor,
  }).from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(subcategories, eq(products.subcategoryId, subcategories.id))
    .where(and(eq(products.active, true), isNull(products.embedding)))
    .orderBy(products.id);

  return seedEmbeddings(pending.map((row) => ({
    id: row.id, text: productEmbeddingText(row),
  })), model, async (batch) => {
    const payload = JSON.stringify(batch.map(({ id, vector }) => ({ id, embedding: JSON.stringify(vector) })));
    await db.execute(sql`
      update ${products} as product
      set embedding = incoming.embedding::vector, embedding_updated_at = now()
      from jsonb_to_recordset(${payload}::jsonb) as incoming(id text, embedding text)
      where product.id = incoming.id and product.active and product.embedding is null
    `);
  });
}
