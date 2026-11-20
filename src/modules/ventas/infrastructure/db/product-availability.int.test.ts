import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb, type Database } from "@/shared/infrastructure/db/client";
import { brands, categories, products, subcategories } from "@/modules/catalogo/infrastructure/db/schema";
import { inventory, productAvailability, warehouses } from "@/modules/ventas/infrastructure/db/schema";

class Rollback extends Error {}

// Ejecuta el escenario en una transacción que siempre se revierte: la base queda intacta.
async function inRolledBackTransaction(scenario: (tx: Database) => Promise<void>) {
  await expect(
    getDb().transaction(async (tx) => {
      await scenario(tx as unknown as Database);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

async function seedProduct(tx: Database, productId: string) {
  await tx.insert(brands).values({ id: "BR-T", name: "Marca test", countryOfOrigin: "Uruguay", positioning: "value" });
  await tx.insert(categories).values({ id: "CAT-T", name: "Categoria test", department: "Electronics" });
  await tx.insert(subcategories).values({ id: "SUB-T", categoryId: "CAT-T", name: "Sub test", sortOrder: 1 });
  await tx.insert(products).values({
    id: productId,
    sku: `SKU-${productId}`,
    name: "Producto test",
    brandId: "BR-T",
    categoryId: "CAT-T",
    subcategoryId: "SUB-T",
    shortDescription: "corta",
    description: "larga",
    recommendedFor: [],
    notRecommendedFor: [],
    keyFeatures: [],
    tags: [],
    color: "Black",
    weightKg: "1.00",
    widthCm: "1.0",
    heightCm: "1.0",
    depthCm: "1.0",
    warrantyMonths: 12,
    returnDays: 30,
    rating: "4.0",
    reviewCount: 1,
    launchDate: "2026-01-01",
    active: true,
    imageUrl: "https://example.test/img.png",
  });
  await tx.insert(warehouses).values([
    { id: "WH-T1", name: "Dep 1", city: "Montevideo", department: "Montevideo", country: "Uruguay", pickupEnabled: true, shippingEnabled: true, stockPriority: 101 },
    { id: "WH-T2", name: "Dep 2", city: "Maldonado", department: "Maldonado", country: "Uruguay", pickupEnabled: true, shippingEnabled: true, stockPriority: 102 },
  ]);
}

describe("product_availability", () => {
  afterAll(async () => {
    await closeDb();
  });

  it("suma on_hand menos reserved de todos los depósitos", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seedProduct(tx, "MN-T-1");
      await tx.insert(inventory).values([
        { productId: "MN-T-1", warehouseId: "WH-T1", onHandQty: 10, reservedQty: 3 },
        { productId: "MN-T-1", warehouseId: "WH-T2", onHandQty: 5, reservedQty: 5 },
      ]);

      const [row] = await tx.select().from(productAvailability).where(eq(productAvailability.productId, "MN-T-1"));

      expect(row.availableQty).toBe(7);
    });
  });

  it("devuelve 0 para un producto sin inventario", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seedProduct(tx, "MN-T-2");

      const [row] = await tx.select().from(productAvailability).where(eq(productAvailability.productId, "MN-T-2"));

      expect(row.availableQty).toBe(0);
    });
  });

  it("rechaza descontar on_hand por debajo de lo reservado", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seedProduct(tx, "MN-T-3");
      await tx.insert(inventory).values({ productId: "MN-T-3", warehouseId: "WH-T1", onHandQty: 4, reservedQty: 2 });

      // La transacción anidada usa un savepoint: el error no aborta la transacción externa.
      await expect(
        tx.transaction(async (sp) => {
          await sp
            .update(inventory)
            .set({ onHandQty: sql`${inventory.onHandQty} - 3` })
            .where(eq(inventory.productId, "MN-T-3"));
        }),
      ).rejects.toThrow();

      const [row] = await tx.select().from(inventory).where(eq(inventory.productId, "MN-T-3"));
      expect(row.onHandQty).toBe(4);
    });
  });
});
