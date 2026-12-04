import type { CatalogProduct } from "@/modules/catalogo/application/search-products";
import type { Cart } from "@/modules/ventas/application/checkout";
import type { ChatMessage } from "@/shared/application/ai-models";

export const HISTORY_WINDOW = 20;
export interface Conversations {
  read(sessionId: string, limit?: number): Promise<ChatMessage[]>;
  append(sessionId: string, user: string, assistant: string): Promise<void>;
}

export type ProductCard = CatalogProduct & { reason?: string };

export type ChatEvent =
  | { type: "status"; message: string }
  | { type: "products"; products: ProductCard[] }
  | { type: "done"; reply: string; cart: Cart }
  | { type: "error"; message: string };
