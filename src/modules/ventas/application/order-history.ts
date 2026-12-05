import type { DeliveryMode } from "./checkout";

export type OrderSummary = {
  id: string;
  number: string;
  total: string;
  currency: string;
  createdAt: string;
  deliveryMode: DeliveryMode | null;
};

export type OrderDetail = OrderSummary & {
  items: { productId: string; name: string; quantity: number; unitPrice: string; subtotal: string }[];
};

export interface OrderHistory {
  list(sessionId: string): Promise<OrderSummary[]>;
  detail(sessionId: string, orderId: string): Promise<OrderDetail | null>;
}
