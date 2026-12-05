import { and, asc, desc, eq } from "drizzle-orm";
import type { OrderHistory } from "@/modules/ventas/application/order-history";
import { formatOrderNumber } from "@/modules/ventas/domain/checkout";
import type { Database } from "@/shared/infrastructure/db/client";
import { orderItems, orders } from "./schema";

const orderFields = {
  id: orders.id, number: orders.number, total: orders.total, currency: orders.currency,
  createdAt: orders.createdAt, deliveryMode: orders.deliveryMode,
};

function summarize({ id, number, total, currency, createdAt, deliveryMode }: Pick<typeof orders.$inferSelect, keyof typeof orderFields>) {
  return { id, number: formatOrderNumber(number), total, currency, createdAt: createdAt.toISOString(), deliveryMode };
}

export class PostgresOrderHistory implements OrderHistory {
  constructor(private readonly db: Database) {}

  async list(sessionId: string) {
    const rows = await this.db.select(orderFields).from(orders).where(eq(orders.sessionId, sessionId))
      .orderBy(desc(orders.createdAt), desc(orders.number));
    return rows.map(summarize);
  }

  async detail(sessionId: string, orderId: string) {
    const [order] = await this.db.select(orderFields).from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.sessionId, sessionId)));
    if (!order) return null;

    const items = await this.db.select({
      productId: orderItems.productId, name: orderItems.productName, quantity: orderItems.quantity,
      unitPrice: orderItems.unitPrice, subtotal: orderItems.subtotal,
    }).from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(asc(orderItems.productId));
    return { ...summarize(order), items };
  }
}
