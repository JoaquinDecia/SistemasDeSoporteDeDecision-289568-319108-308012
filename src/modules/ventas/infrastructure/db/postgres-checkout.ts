import { createHash } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { prices, products } from "@/modules/catalogo/infrastructure/db/schema";
import { EMPTY_CART, type Cart, type CartChange, type Checkout, type DeliveryMode } from "@/modules/ventas/application/checkout";
import { ShoppingCart, type CartLine } from "@/modules/ventas/domain/cart";
import { calculateTotals, planStockDeduction } from "@/modules/ventas/domain/checkout";
import { DomainError } from "@/shared/domain/domain-error";
import type { Database, DatabaseTransaction } from "@/shared/infrastructure/db/client";
import { cartItems, carts, inventory, orderItems, orders, productAvailability, warehouses } from "./schema";

type SaleLine = CartLine & { sku: string; currency: string; active: boolean };

export class PostgresCheckout implements Checkout {
  constructor(private readonly db: Database | DatabaseTransaction) {}

  async read(sessionId: string): Promise<Cart> {
    const [cart] = await this.db.select({ id: carts.id }).from(carts).where(eq(carts.sessionId, sessionId));
    if (!cart) return EMPTY_CART;
    return summarizeCart(cart.id, await readLines(this.db, cart.id));
  }

  add(sessionId: string, productId: string, quantity: number): Promise<Cart> {
    return this.change(sessionId, { action: "add", productId, quantity });
  }

  async change(sessionId: string, change: CartChange): Promise<Cart> {
    return this.db.transaction(async (tx) => {
      if (change.action === "add") await tx.insert(carts).values({ sessionId }).onConflictDoNothing();
      const cartId = await lockCart(tx, sessionId);
      if (!cartId && change.action === "remove") return EMPTY_CART;
      if (!cartId && change.action === "setQuantity") throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");
      if (!cartId) throw new DomainError("CARRITO_CAMBIO", "El carrito cambió. Volvé a intentar.");

      const { productId } = change;
      const cart = new ShoppingCart(await readLines(tx, cartId));
      if (change.action === "remove") {
        cart.remove(productId);
      } else {
        const [product] = await tx.select({
          productId: products.id,
          name: products.name,
          unitPrice: prices.currentPrice,
          available: productAvailability.availableQty,
        }).from(products)
          .innerJoin(prices, eq(prices.productId, products.id))
          .innerJoin(productAvailability, eq(productAvailability.productId, products.id))
          .where(and(eq(products.id, productId), eq(products.active, true)));
        if (!product) throw new DomainError("PRODUCTO_NO_DISPONIBLE", "El producto ya no está disponible.");

        const { available, ...line } = product;
        if (change.action === "add") cart.add(line, change.quantity, available);
        else cart.setQuantity(productId, change.quantity, available);
      }

      const updated = cart.items.find((item) => item.productId === productId);
      if (updated) {
        const { quantity } = updated;
        await tx.insert(cartItems).values({ cartId, productId, quantity })
          .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.productId], set: { quantity } });
      } else {
        await tx.delete(cartItems).where(and(eq(cartItems.cartId, cartId), eq(cartItems.productId, productId)));
      }
      return summarizeCart(cartId, await readLines(tx, cartId));
    });
  }

  async confirm(sessionId: string, cartToken: string, deliveryMode: DeliveryMode) {
    return this.db.transaction(async (tx) => {
      const cartId = await lockCart(tx, sessionId);
      if (!cartId) throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");

      const items = await readLines(tx, cartId);
      if (items.length === 0) throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");
      if (summarizeCart(cartId, items).token !== cartToken) {
        throw new DomainError("CARRITO_CAMBIO", "El carrito cambió. Revisalo antes de confirmar.");
      }
      if (items.some(({ active }) => !active)) {
        throw new DomainError("PRODUCTO_NO_DISPONIBLE", "Un producto del carrito ya no está disponible.");
      }

      const stocks = await tx.select({
        productId: inventory.productId,
        warehouseId: inventory.warehouseId,
        onHand: inventory.onHandQty,
        reserved: inventory.reservedQty,
      }).from(inventory)
        .innerJoin(warehouses, eq(warehouses.id, inventory.warehouseId))
        .where(inArray(inventory.productId, items.map(({ productId }) => productId)))
        .orderBy(asc(inventory.productId), asc(warehouses.stockPriority))
        .for("update", { of: inventory });

      for (const item of items) {
        const deductions = planStockDeduction(stocks.filter((stock) => stock.productId === item.productId), item.quantity);
        for (const deduction of deductions) {
          await tx.update(inventory)
            .set({ onHandQty: sql`${inventory.onHandQty} - ${deduction.quantity}`, updatedAt: new Date() })
            .where(and(eq(inventory.productId, item.productId), eq(inventory.warehouseId, deduction.warehouseId)));
        }
      }

      const { total, subtotals } = calculateTotals(items);
      const currency = items[0].currency;
      const [order] = await tx.insert(orders).values({ sessionId, currency, total, deliveryMode })
        .returning({ id: orders.id, number: orders.number });
      await tx.insert(orderItems).values(items.map((item, index) => ({
        orderId: order.id, productId: item.productId, sku: item.sku, productName: item.name,
        unitPrice: item.unitPrice, quantity: item.quantity, subtotal: subtotals[index],
      })));
      await tx.delete(carts).where(eq(carts.id, cartId));

      return { number: `ORD-${String(order.number).padStart(6, "0")}`, total, currency, deliveryMode };
    });
  }
}

async function lockCart(tx: DatabaseTransaction, sessionId: string) {
  const [cart] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.sessionId, sessionId)).for("update");
  return cart?.id;
}

function readLines(db: Database | DatabaseTransaction, cartId: string) {
  return db.select({
    productId: products.id, sku: products.sku, name: products.name,
    unitPrice: prices.currentPrice, quantity: cartItems.quantity, currency: prices.currency, active: products.active,
  }).from(cartItems)
    .innerJoin(products, eq(products.id, cartItems.productId))
    .innerJoin(prices, eq(prices.productId, cartItems.productId))
    .where(eq(cartItems.cartId, cartId))
    .orderBy(asc(products.id));
}

function summarizeCart(cartId: string, lines: SaleLine[]): Cart {
  if (lines.length === 0) return EMPTY_CART;
  const token = createHash("sha256").update(JSON.stringify([cartId, lines])).digest("hex");
  return {
    token, total: new ShoppingCart(lines).total, currency: lines[0].currency,
    items: lines.map(({ productId, name, unitPrice, quantity }) => ({ productId, name, unitPrice, quantity })),
  };
}
