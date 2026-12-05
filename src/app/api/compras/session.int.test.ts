import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import type { CatalogProduct } from "@/modules/catalogo/application/search-products";
import type { Cart, CartChange } from "@/modules/ventas/application/checkout";
import { inventory, orders } from "@/modules/ventas/infrastructure/db/schema";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { GET, POST } from "./route";

const cookieName = "mercanova_session";
const createdIds: string[] = [];

async function visit(sessionId?: string) {
  const request = new NextRequest("https://localhost/api/compras", {
    headers: sessionId ? { cookie: cookieName + "=" + sessionId } : undefined,
  });
  const response = await GET(request);
  const cookieId = response.cookies.get(cookieName)?.value;
  if (cookieId) createdIds.push(cookieId);
  return { response, cookieId };
}

function post(sessionId: string, body: Record<string, unknown>) {
  return POST(new NextRequest("https://localhost/api/compras", {
    method: "POST",
    headers: { cookie: cookieName + "=" + sessionId, "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
}

function changeCart(sessionId: string, change: CartChange) {
  return post(sessionId, change);
}

afterEach(async () => {
  if (createdIds.length) {
    await getDb().delete(sessions).where(inArray(sessions.id, createdIds));
    createdIds.length = 0;
  }
});

describe("confirmación del checkout", () => {
  it("exige una modalidad simulada y registra una sola orden con el carrito revisado", async () => {
    const { response, cookieId } = await visit();
    const { products }: { products: CatalogProduct[] } = await response.json();
    const product = products.find(({ available }) => available >= 2)!;
    const db = getDb();
    const stock = await db.select().from(inventory).where(eq(inventory.productId, product.id));
    const orderFilter = eq(orders.sessionId, cookieId!);
    const confirm = (cartToken: string, deliveryMode?: string) =>
      post(cookieId!, { action: "confirm", cartToken, deliveryMode });

    try {
      const added = await changeCart(cookieId!, { action: "add", productId: product.id, quantity: 1 });
      const { cart }: { cart: Cart } = await added.json();
      expect(await db.select().from(orders).where(orderFilter)).toEqual([]);
      expect((await confirm(cart.token!)).status).toBe(400);
      expect((await confirm(cart.token!, "courier")).status).toBe(400);

      const changed = await changeCart(cookieId!, { action: "setQuantity", productId: product.id, quantity: 2 });
      const { cart: updated }: { cart: Cart } = await changed.json();
      const rejected = await confirm(cart.token!, "pickup");
      expect(rejected.status).toBe(409);
      expect(await rejected.json()).toMatchObject({ code: "CARRITO_CAMBIO" });
      expect(await db.select().from(orders).where(orderFilter)).toEqual([]);
      expect(await db.select().from(inventory).where(eq(inventory.productId, product.id)))
        .toEqual(expect.arrayContaining(stock));
      expect(await (await visit(cookieId)).response.json()).toMatchObject({ cart: updated });

      const result = await confirm(updated.token!, "pickup");
      expect(result.status).toBe(200);
      expect(await result.json()).toMatchObject({ order: { number: expect.stringMatching(/^ORD-/), deliveryMode: "pickup" } });
      expect((await confirm(updated.token!, "pickup")).status).toBe(409);
      expect(await db.select().from(orders).where(orderFilter)).toMatchObject([{ deliveryMode: "pickup", total: updated.total }]);
    } finally {
      await db.delete(orders).where(orderFilter);
      for (const { warehouseId, onHandQty, updatedAt } of stock) {
        await db.update(inventory).set({ onHandQty, updatedAt })
          .where(and(eq(inventory.productId, product.id), eq(inventory.warehouseId, warehouseId)));
      }
    }
  });
});

afterAll(closeDb);

describe("sesión anónima de la tienda", () => {
  it("entrega una cookie privada y persiste la sesión en la primera visita", async () => {
    const { response, cookieId } = await visit();

    expect(response.status).toBe(200);
    expect(cookieId).toBeTruthy();
    expect(response.cookies.get(cookieName)).toMatchObject({ httpOnly: true, sameSite: "strict", secure: true, path: "/" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    const records = await getDb().select().from(sessions).where(eq(sessions.id, cookieId!));
    expect(records).toHaveLength(1);
  });

  it("reutiliza la sesión después de recargar y volver a conectar a Postgres", async () => {
    const { cookieId } = await visit();
    expect(cookieId).toBeTruthy();
    await closeDb();

    const { response, cookieId: replacement } = await visit(cookieId);

    expect(response.status).toBe(200);
    expect(replacement).toBeUndefined();
  });

  it.each(["no-es-un-uuid", randomUUID()])("reemplaza una cookie sin sesión válida (%s)", async (id) => {
    const { response, cookieId } = await visit(id);

    expect(response.status).toBe(200);
    expect(cookieId).toBeTruthy();
    expect(cookieId).not.toBe(id);
  });
});

describe("carrito por sesión", () => {
  it("persiste los cambios y mantiene aisladas dos sesiones", async () => {
    const { response, cookieId } = await visit();
    const other = await visit();
    const { products }: { products: CatalogProduct[] } = await response.json();
    const product = products.find(({ available }) => available >= 2)!;
    const productId = product.id;

    const added = await changeCart(cookieId!, { action: "add", productId, quantity: 1 });
    expect(added.status).toBe(200);
    expect(await added.json()).toMatchObject({ cart: { total: product.currentPrice } });

    const changed = await changeCart(cookieId!, { action: "setQuantity", productId, quantity: 2 });
    expect(changed.status).toBe(200);
    const { cart }: { cart: Cart } = await changed.json();
    expect(cart.items).toMatchObject([{ productId, quantity: 2 }]);
    const rejected = await changeCart(cookieId!, { action: "setQuantity", productId, quantity: product.available + 1 });
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toMatchObject({ error: expect.stringMatching(/no hay stock/i) });

    await closeDb();
    expect(await (await visit(cookieId)).response.json()).toMatchObject({ cart });
    expect(await (await visit(other.cookieId)).response.json()).toMatchObject({ cart: { items: [] } });

    const removed = await changeCart(cookieId!, { action: "remove", productId });
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({ cart: { items: [], total: "0.00", token: null } });
  });

  it("serializa agregados simultáneos al carrito sin perder unidades", async () => {
    const { response, cookieId } = await visit();
    const { products }: { products: CatalogProduct[] } = await response.json();
    const product = products.find(({ available }) => available >= 2)!;
    const action = { action: "add", productId: product.id, quantity: 1 } as const;

    const results = await Promise.all([changeCart(cookieId!, action), changeCart(cookieId!, action)]);

    expect(results.map((result) => result.status)).toEqual([200, 200]);
    expect(await (await visit(cookieId)).response.json()).toMatchObject({
      cart: { items: [{ productId: product.id, quantity: 2 }] },
    });
  });
});
