import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { prepareShoppingChat, saveShoppingTurn } from "@/modules/asistente/application/shopping-chat";
import { PostgresConversations } from "@/modules/asistente/infrastructure/db/postgres-conversations";
import { PostgresCatalogSearch } from "@/modules/catalogo/infrastructure/db/catalog-search";
import { brands, categories, prices, products, subcategories } from "@/modules/catalogo/infrastructure/db/schema";
import { EMPTY_CART } from "@/modules/ventas/application/checkout";
import { PostgresCheckout } from "@/modules/ventas/infrastructure/db/postgres-checkout";
import { inventory, orderItems, orders, warehouses } from "@/modules/ventas/infrastructure/db/schema";
import { FakeAiModel } from "@/shared/infrastructure/ai/fake-model";
import { closeDb, getDb, type DatabaseTransaction } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";

class Rollback extends Error {}

async function scenario(run: (tx: DatabaseTransaction, sessionId: string) => Promise<void>) {
  await expect(getDb().transaction(async (tx) => {
    const [session] = await tx.insert(sessions).values({}).returning({ id: sessions.id });
    await tx.insert(brands).values({ id: "BR-M1", name: "Marca M1", countryOfOrigin: "Uruguay", positioning: "value" });
    await tx.insert(categories).values({ id: "CAT-M1", name: "Categoría M1", department: "Electronics" });
    await tx.insert(subcategories).values({ id: "SUB-M1", categoryId: "CAT-M1", name: "Sub M1", sortOrder: 1 });
    await tx.insert(products).values({
      id: "M1-DEMO", sku: "M1-DEMO", name: "Modelo Demo M1", brandId: "BR-M1", categoryId: "CAT-M1",
      subcategoryId: "SUB-M1", shortDescription: "Buscar Demomercanova", description: "Producto de prueba",
      recommendedFor: [], notRecommendedFor: [], keyFeatures: [], tags: [], color: "Black",
      weightKg: "1.00", widthCm: "1.0", heightCm: "1.0", depthCm: "1.0", warrantyMonths: 12,
      returnDays: 30, rating: "4.0", reviewCount: 1, launchDate: "2026-01-01", active: true,
      imageUrl: "https://example.test/m1.png",
    });
    await tx.insert(prices).values({
      productId: "M1-DEMO", currency: "USD", listPrice: "9.99", currentPrice: "9.99",
      discountPercent: 0, taxIncluded: true, updatedAt: new Date(),
    });
    await tx.insert(warehouses).values({
      id: "WH-M1", name: "Depósito M1", city: "Montevideo", department: "Montevideo", country: "Uruguay",
      pickupEnabled: true, shippingEnabled: true, stockPriority: 103,
    });
    await tx.insert(inventory).values({ productId: "M1-DEMO", warehouseId: "WH-M1", onHandQty: 5, reservedQty: 2 });
    await run(tx, session.id);
    throw new Rollback();
  })).rejects.toBeInstanceOf(Rollback);
}

const model = new FakeAiModel(undefined, undefined, async (tools) => {
  if (!tools.buscar_productos) return {
    tipoProducto: "Demomercanova", uso: null, presupuestoMaximo: null, faltantes: [], accionCarrito: "agregar",
  };
  const found = await tools.buscar_productos.execute({ texto: "Demomercanova", precioMaximo: 10 });
  expect(found).toEqual([expect.objectContaining({ id: "M1-DEMO", currentPrice: "9.99", available: 3 })]);
  expect(await tools.agregar_al_carrito.execute({ productoId: "M1-DEMO", cantidad: 2 })).toEqual({ aceptado: true });
  return { faltaTipoDeProducto: false };
});

describe("recorrido de compra con el modelo simulado", () => {
  afterAll(closeDb);

  it("agrega un resultado de la tool y crea la orden solo al confirmar el carrito", async () => {
    await scenario(async (tx, sessionId) => {
      const checkout = new PostgresCheckout(tx);
      const message = "Buscá un Demomercanova y agregá dos";
      const turn = await prepareShoppingChat(message, model, new PostgresCatalogSearch(tx));
      const cart = await saveShoppingTurn(sessionId, message, turn, checkout, new PostgresConversations(tx));
      expect(cart.items).toEqual([{ productId: "M1-DEMO", name: "Modelo Demo M1", unitPrice: "9.99", quantity: 2 }]);
      expect(await tx.select().from(orders).where(eq(orders.sessionId, sessionId))).toHaveLength(0);
      expect(cart.token).toEqual(expect.any(String));

      const order = await checkout.confirm(sessionId, cart.token!, "delivery");
      expect(order).toEqual({
        number: expect.stringMatching(/^ORD-\d{6,}$/), total: "19.98", currency: "USD", deliveryMode: "delivery",
      });
      expect(await checkout.read(sessionId)).toMatchObject({ items: [], token: null });
      await expect(checkout.confirm(sessionId, cart.token!, "delivery")).rejects.toMatchObject({ code: "CARRITO_VACIO" });

      const [saved] = await tx.select({ total: orders.total, subtotal: orderItems.subtotal })
        .from(orders).innerJoin(orderItems, eq(orderItems.orderId, orders.id))
        .where(eq(orders.sessionId, sessionId));
      expect(saved).toEqual({ total: "19.98", subtotal: "19.98" });
      const [stock] = await tx.select().from(inventory)
        .where(and(eq(inventory.productId, "M1-DEMO"), eq(inventory.warehouseId, "WH-M1")));
      expect(stock).toMatchObject({ onHandQty: 3, reservedQty: 2 });
    });
  });

  it("rechaza agregar un producto que no pasó el filtro de precio, aunque exista y tenga stock", async () => {
    await scenario(async (tx, sessionId) => {
      const checkout = new PostgresCheckout(tx);
      const catalog = new PostgresCatalogSearch(tx);
      const simulatedModel = new FakeAiModel(undefined, undefined, async (tools) => {
        if (!tools.buscar_productos) return {
          tipoProducto: "Demomercanova", uso: null, presupuestoMaximo: 1, faltantes: [], accionCarrito: "agregar",
        };
        expect(await tools.buscar_productos.execute({ texto: "Demomercanova", precioMaximo: 1 })).toEqual([]);
        expect(await tools.agregar_al_carrito.execute({ productoId: "M1-DEMO", cantidad: 1 }))
          .toMatchObject({ aceptado: false });
        return { faltaTipoDeProducto: false };
      });
      const message = "Agregá un Demomercanova de hasta un dólar";

      const turn = await prepareShoppingChat(message, simulatedModel, catalog);
      const cart = await saveShoppingTurn(sessionId, message, turn, checkout, new PostgresConversations(tx));

      expect(turn.reply).toContain("No encontré productos disponibles con esos filtros");
      expect(cart).toEqual(EMPTY_CART);
      expect(await checkout.read(sessionId)).toEqual(EMPTY_CART);
    });
  });

  it("conserva el carrito y evita la orden si el stock baja antes de confirmar", async () => {
    await scenario(async (tx, sessionId) => {
      const checkout = new PostgresCheckout(tx);
      const cart = await checkout.add(sessionId, "M1-DEMO", 2);
      await tx.update(inventory).set({ onHandQty: 3 }).where(eq(inventory.productId, "M1-DEMO"));

      await expect(checkout.confirm(sessionId, cart.token!, "delivery")).rejects.toMatchObject({ code: "STOCK_INSUFICIENTE" });
      expect(await checkout.read(sessionId)).toEqual(cart);
      expect(await tx.select().from(orders).where(eq(orders.sessionId, sessionId))).toHaveLength(0);
    });
  });

  it("revierte la orden y el primer descuento si PostgreSQL rechaza el segundo", async () => {
    await scenario(async (tx, sessionId) => {
      const checkout = new PostgresCheckout(tx);
      const stockFilter = eq(inventory.productId, "M1-DEMO");
      const orderFilter = eq(orders.sessionId, sessionId);
      await tx.update(inventory).set({ reservedQty: 4 }).where(stockFilter);
      await tx.insert(warehouses).values({
        id: "WH-M1-FALLA", name: "Depósito secundario", city: "Montevideo", department: "Montevideo",
        country: "Uruguay", pickupEnabled: true, shippingEnabled: true, stockPriority: 104,
      });
      await tx.insert(inventory).values({ productId: "M1-DEMO", warehouseId: "WH-M1-FALLA", onHandQty: 5, reservedQty: 4 });
      const cart = await checkout.add(sessionId, "M1-DEMO", 2);
      const readStock = () => tx.select().from(inventory).where(stockFilter).orderBy(inventory.warehouseId);
      const stockBefore = await readStock();

      // El primer depósito permite el descuento. El segundo lo rechaza.
      await tx.execute(sql`
        ALTER TABLE inventory ADD CONSTRAINT test_falla_descuento
        CHECK (product_id <> 'M1-DEMO' OR warehouse_id <> 'WH-M1-FALLA' OR on_hand_qty >= 5) NOT VALID
      `);
      await expect(checkout.confirm(sessionId, cart.token!, "delivery")).rejects.toMatchObject({
        cause: { code: "23514", constraint_name: "test_falla_descuento" },
      });

      expect(await tx.select().from(orders).where(orderFilter)).toEqual([]);
      expect(await tx.select().from(orderItems).where(eq(orderItems.productId, "M1-DEMO"))).toEqual([]);
      expect(await readStock()).toEqual(stockBefore);
      expect(await checkout.read(sessionId)).toEqual(cart);
    });
  });
});
