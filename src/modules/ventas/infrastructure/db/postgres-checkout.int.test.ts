import { and, eq, inArray } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { PostgresCatalogBrowse } from "@/modules/catalogo/infrastructure/db/catalog-browse";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { PostgresCheckout } from "./postgres-checkout";
import { inventory, orders, productAvailability } from "./schema";

afterAll(closeDb);

it("confirma solo una de dos compras simultáneas por la última unidad", async () => {
  const db = getDb();
  const checkout = new PostgresCheckout(db);
  const products = await new PostgresCatalogBrowse(db).list({});
  const product = products.find(({ available }) => available > 0)!;
  const stock = await db.select().from(inventory).where(eq(inventory.productId, product.id));
  const sessionRows = await db.insert(sessions).values([{}, {}]).returning({ id: sessions.id });
  const ids = sessionRows.map(({ id }) => id);

  try {
    for (const [index, row] of stock.entries()) {
      await db.update(inventory).set({ onHandQty: row.reservedQty + (index === 0 ? 1 : 0) })
        .where(and(eq(inventory.productId, product.id), eq(inventory.warehouseId, row.warehouseId)));
    }
    const carts = await Promise.all(ids.map((id) => checkout.add(id, product.id, 1)));

    const outcomes = await Promise.allSettled(ids.map((id, index) => checkout.confirm(id, carts[index].token!, "pickup")));

    const winner = outcomes.findIndex((outcome) => outcome.status === "fulfilled");
    expect(winner).toBeGreaterThanOrEqual(0);
    const loser = 1 - winner;
    expect(outcomes[loser]).toMatchObject({ status: "rejected", reason: { code: "STOCK_INSUFICIENTE" } });
    expect(await db.select().from(orders).where(inArray(orders.sessionId, ids))).toMatchObject([{ sessionId: ids[winner] }]);
    expect(await checkout.read(ids[winner])).toMatchObject({ items: [] });
    expect(await checkout.read(ids[loser])).toEqual(carts[loser]);
    expect(await db.select().from(productAvailability).where(eq(productAvailability.productId, product.id)))
      .toMatchObject([{ availableQty: 0 }]);
  } finally {
    await db.delete(orders).where(inArray(orders.sessionId, ids));
    await db.delete(sessions).where(inArray(sessions.id, ids));
    for (const { warehouseId, onHandQty, updatedAt } of stock) {
      await db.update(inventory).set({ onHandQty, updatedAt })
        .where(and(eq(inventory.productId, product.id), eq(inventory.warehouseId, warehouseId)));
    }
  }
});
