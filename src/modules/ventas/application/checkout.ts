export type CartItem = {
  productId: string;
  name: string;
  unitPrice: string;
  quantity: number;
};

export type Cart = {
  items: CartItem[];
  token: string | null;
  total: string;
  currency: string;
};

export const EMPTY_CART: Cart = { items: [], token: null, total: "0.00", currency: "USD" };

export type CartChange =
  | { action: "add" | "setQuantity"; productId: string; quantity: number }
  | { action: "remove"; productId: string };

export const DELIVERY_MODES = ["delivery", "pickup"] as const;
export type DeliveryMode = typeof DELIVERY_MODES[number];

export type ConfirmedOrder = { number: string; total: string; currency: string; deliveryMode: DeliveryMode };

export interface Checkout {
  read(sessionId: string): Promise<Cart>;
  add(sessionId: string, productId: string, quantity: number): Promise<Cart>;
  change(sessionId: string, change: CartChange): Promise<Cart>;
  confirm(sessionId: string, cartToken: string, deliveryMode: DeliveryMode): Promise<ConfirmedOrder>;
}
