import type { CatalogDetail } from "@/modules/catalogo/application/browse-catalog";
import type { CatalogProduct } from "@/modules/catalogo/application/search-products";
import type { Cart } from "@/modules/ventas/application/checkout";
import type { ChatMessage } from "@/shared/application/ai-models";

import type { ToolTrace } from "./tool-trace";

export const HISTORY_WINDOW = 20;
export interface Conversations {
  read(sessionId: string, limit?: number): Promise<ChatMessage[]>;
  append(sessionId: string, user: string, assistant: string, traces?: ToolTrace[]): Promise<void>;
}

export type ProductCard = CatalogProduct & { reason?: string };

export type ChatEvent =
  | { type: "status"; message: string }
  | { type: "products"; products: ProductCard[] }
  | { type: "comparison"; products: CatalogDetail[] }
  | { type: "done"; reply: string; cart: Cart }
  | { type: "error"; code: string; message: string };
