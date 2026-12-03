import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { inventory } from "@/modules/ventas/infrastructure/db/schema";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { PostgresCatalogBrowse } from "./catalog-browse";
import { products } from "./schema";

afterAll(closeDb);

describe("catálogo de la tienda", () => {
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
