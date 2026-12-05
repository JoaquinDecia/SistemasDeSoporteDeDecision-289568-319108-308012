import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { inventory } from "@/modules/ventas/infrastructure/db/schema";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { PostgresCatalogBrowse } from "./catalog-browse";
import { productRelations, products } from "./schema";

afterAll(closeDb);

describe("catálogo de la tienda", () => {
  it("busca referencias exactas y lee sustitutos dirigidos ordenados por fuerza", async () => {
    const db = getDb();
    const catalog = new PostgresCatalogBrowse(db);
    const [sample] = await db.select({ id: products.id, sku: products.sku }).from(products)
      .where(eq(products.active, true)).orderBy(products.id).limit(1);
    expect(await catalog.exact(sample.sku.toLowerCase())).toMatchObject({ id: sample.id });
    expect(await catalog.exact("MN-NO-EXISTE")).toBeNull();

    const choices = await catalog.alternatives(sample.id);
    const relationRows = await db.select().from(productRelations).where(and(
      eq(productRelations.productId, sample.id), eq(productRelations.relationType, "alternative_to"),
    ));
    expect(relationRows.length).toBeGreaterThan(0);
    for (const choice of choices) {
      expect(choice.available).toBeGreaterThan(0);
      expect(relationRows.some((edge) => edge.relatedProductId === choice.id)).toBe(true);
    }
    expect(await catalog.alternatives(sample.id, { maxPrice: 0.01 })).toEqual([]);
    expect(await catalog.alternatives(sample.id, { brand: "Marca inexistente" })).toEqual([]);
    expect(await catalog.alternatives(sample.id, { category: "Categoría inexistente" })).toEqual([]);
  });

  it("distingue un nombre exacto compartido de una referencia inexistente", async () => {
    const catalog = new PostgresCatalogBrowse(getDb());

    const result = await catalog.exact("Kairo Drive Pro 2TB");

    expect(result).toMatchObject({
      kind: "ambiguous",
      candidates: [{ id: "MN-SSD-0004", sku: expect.any(String) }, { id: "MN-SSD-0008", sku: expect.any(String) }],
    });
  });

  it("combina categoría, marca y tope de precio", async () => {
    const catalog = new PostgresCatalogBrowse(getDb());
    const [sample] = await catalog.list({});
    expect(sample).toBeDefined();
    const [row] = await getDb().select().from(products).where(eq(products.id, sample.id));
    const results = await catalog.list({
      category: row.categoryId, brand: row.brandId, maxPrice: Number(sample.currentPrice),
    });
    expect(results.some(({ id }) => id === sample.id)).toBe(true);
    for (const item of results) {
      const [match] = await getDb().select({ id: products.id }).from(products).where(and(
        eq(products.id, item.id), eq(products.categoryId, row.categoryId), eq(products.brandId, row.brandId),
      ));
      expect(match).toBeDefined();
      expect(Number(item.currentPrice)).toBeLessThanOrEqual(Number(sample.currentPrice));
    }
  });

  it("muestra un producto agotado con precio y especificaciones al consultar su detalle", async () => {
    const db = getDb();
    const catalog = new PostgresCatalogBrowse(db);
    const [sample] = await catalog.list({});
    const rows = await db.select().from(inventory).where(eq(inventory.productId, sample.id));
    expect(rows.length).toBeGreaterThan(0);
    try {
      await db.update(inventory).set({ onHandQty: 0, reservedQty: 0 }).where(eq(inventory.productId, sample.id));
      expect((await catalog.list({})).find(({ id }) => id === sample.id)?.available).toBe(0);
      const detail = await catalog.detail(sample.id);
      expect(detail).toMatchObject({ available: 0, currentPrice: sample.currentPrice });
      expect(detail?.specs.length).toBeGreaterThan(0);
    } finally {
      for (const row of rows) {
        await db.update(inventory).set({ onHandQty: row.onHandQty, reservedQty: row.reservedQty })
          .where(and(eq(inventory.productId, row.productId), eq(inventory.warehouseId, row.warehouseId)));
      }
    }
  });
});
