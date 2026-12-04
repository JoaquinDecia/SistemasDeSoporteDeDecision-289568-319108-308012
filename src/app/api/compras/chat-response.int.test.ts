import { inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { HISTORY_WINDOW, type ChatEvent } from "@/modules/asistente/application/conversation";
import { PostgresConversations } from "@/modules/asistente/infrastructure/db/postgres-conversations";
import { EMPTY_CART, type Checkout } from "@/modules/ventas/application/checkout";
import { type StructuredChat, type ToolChatModel } from "@/shared/application/ai-models";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { chatResponse } from "./chat-response";
import { GET } from "./route";

const ids: string[] = [];
async function session() {
  const [row] = await getDb().insert(sessions).values({}).returning({ id: sessions.id });
  ids.push(row.id);
  return row.id;
}

afterEach(async () => {
  if (ids.length) await getDb().delete(sessions).where(inArray(sessions.id, ids.splice(0)));
});
afterAll(closeDb);

const checkout: Checkout = {
  async read() { return EMPTY_CART; },
  async add() { throw new Error("No se esperaba modificar el carrito"); },
  async confirm() { throw new Error("No se esperaba confirmar"); },
};

describe("streaming e historial de tienda", () => {
  it("transmite eventos antes de terminar, limita el contexto y recupera la conversación por cookie", async () => {
    const id = await session();
    const other = await session();
    const storage = new PostgresConversations(getDb());
    for (let i = 0; i < HISTORY_WINDOW / 2 + 2; i++) {
      await storage.append(id, "Consulta " + i, "Respuesta " + i);
    }
    let resume!: () => void;
    const waiting = new Promise<void>((resolve) => { resume = resolve; });
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba un chat sin tools"); },
      async structuredChat<T>(call: StructuredChat<T>): Promise<T> {
        expect(call.stream).toBe(true);
        expect(call.messages).toHaveLength(HISTORY_WINDOW + 1);
        expect(call.messages[0]?.content).toBe("Consulta 2");
        expect(call.messages.at(-1)?.content).toBe("Buscá un monitor");
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
        await waiting;
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };
    const response = chatResponse({ message: "Buscá un monitor", sessionId: id, signal: new AbortController().signal }, {
      model, catalog: { async search() { return []; } }, checkout, conversations: storage,
    });
    const reader = response.body!.getReader();
    const next = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value)) as ChatEvent;
    try {
      expect(response.headers.get("content-type")).toContain("application/x-ndjson");
      expect(await next()).toMatchObject({ type: "status" });
      expect(await next()).toMatchObject({ type: "status" });
      expect(await next()).toEqual({ type: "products", products: [] });
    } finally {
      resume();
    }
    expect(await next()).toMatchObject({ type: "done", cart: EMPTY_CART });
    expect((await reader.read()).done).toBe(true);
    await closeDb();

    async function reload(sessionId: string) {
      const response = await GET(new NextRequest("http://localhost/api/compras", {
        headers: { cookie: "mercanova_session=" + sessionId },
      }));
      expect(response.status).toBe(200);
      return (await response.json()).history;
    }
    const restored = await reload(id);
    expect(restored).toHaveLength(HISTORY_WINDOW + 6);
    expect(restored[0]).toEqual({ role: "user", content: "Consulta 0" });
    expect(restored.at(-2)).toEqual({ role: "user", content: "Buscá un monitor" });
    expect(restored.at(-1)).toMatchObject({ role: "assistant" });
    expect(await reload(other)).toEqual([]);
  });
});
