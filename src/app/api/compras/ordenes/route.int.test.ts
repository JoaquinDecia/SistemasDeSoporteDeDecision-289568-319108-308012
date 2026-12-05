import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, expect, it } from "vitest";
import { products } from "@/modules/catalogo/infrastructure/db/schema";
import { orderItems, orders } from "@/modules/ventas/infrastructure/db/schema";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { GET } from "./route";

afterAll(closeDb);

function visit(sessionId?: string, orderId?: string) {
  const url = new URL("https://localhost/api/compras/ordenes");
  if (orderId) url.searchParams.set("id", orderId);
  return GET(new NextRequest(url, {
    headers: sessionId ? { cookie: "mercanova_session=" + sessionId } : undefined,
  }));
}

it("lee el historial persistido con los datos de compra y aísla las sesiones", async () => {
  const db = getDb();
  const [owner] = await db.insert(sessions).values({}).returning({ id: sessions.id });
  const [other] = await db.insert(sessions).values({}).returning({ id: sessions.id });

  try {
    const [product] = await db.select({ id: products.id, sku: products.sku }).from(products).limit(1);
    const createdAt = new Date("2026-11-28T14:00:00Z");
    const [first, newest] = await db.insert(orders).values([
      { sessionId: owner.id, currency: "USD", total: "21.50", createdAt },
      { sessionId: owner.id, currency: "USD", total: "12.00", deliveryMode: "pickup", createdAt: new Date("2026-11-29") },
    ]).returning();
    await db.insert(orderItems).values({
      orderId: first.id, productId: product.id, sku: product.sku, productName: "Nombre registrado al comprar",
      unitPrice: "10.75", quantity: 2, subtotal: "21.50",
    });
    await closeDb();

    const list = await visit(owner.id);
    expect(list.headers.get("cache-control")).toContain("no-store");
    expect(await list.json()).toMatchObject({ orders: [
      { id: newest.id, deliveryMode: "pickup" },
      { id: first.id, deliveryMode: null, number: `ORD-${String(first.number).padStart(6, "0")}` },
    ] });
    expect(await (await visit(owner.id, first.id)).json()).toMatchObject({
      order: { createdAt: createdAt.toISOString(), total: "21.50", items: [
        { productId: product.id, name: "Nombre registrado al comprar", quantity: 2, unitPrice: "10.75", subtotal: "21.50" },
      ] },
    });
    expect(await (await visit(other.id)).json()).toEqual({ orders: [] });
    expect((await visit(other.id, first.id)).status).toBe(404);
    expect((await visit(undefined, first.id)).status).toBe(404);
  } finally {
    const activeDb = getDb();
    await activeDb.delete(orders).where(eq(orders.sessionId, owner.id));
    await activeDb.delete(sessions).where(eq(sessions.id, owner.id));
    await activeDb.delete(sessions).where(eq(sessions.id, other.id));
  }
});
