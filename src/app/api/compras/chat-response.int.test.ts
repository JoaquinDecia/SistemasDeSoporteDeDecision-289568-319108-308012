import { inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { HISTORY_WINDOW, type ChatEvent } from "@/modules/asistente/application/conversation";
import { saveShoppingTurn } from "@/modules/asistente/application/shopping-chat";
import { PostgresConversations } from "@/modules/asistente/infrastructure/db/postgres-conversations";
import { PostgresCatalogBrowse } from "@/modules/catalogo/infrastructure/db/catalog-browse";
import { PostgresCatalogSearch } from "@/modules/catalogo/infrastructure/db/catalog-search";
import { EMPTY_CART } from "@/modules/ventas/application/checkout";
import { PostgresCheckout } from "@/modules/ventas/infrastructure/db/postgres-checkout";
import { AiError, type StructuredChat, type ToolChatModel } from "@/shared/application/ai-models";
import { FakeAiModel } from "@/shared/infrastructure/ai/fake-model";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { chatResponse } from "./chat-response";
import { GET, POST } from "./route";

const ids: string[] = [];
async function session() {
  const [row] = await getDb().insert(sessions).values({}).returning({ id: sessions.id });
  ids.push(row.id);
  return row.id;
}

afterEach(async () => {
  vi.restoreAllMocks();
  if (ids.length) await getDb().delete(sessions).where(inArray(sessions.id, ids.splice(0)));
});
afterAll(closeDb);

describe("streaming e historial de tienda", () => {
  it("compara precios, stock y especificaciones del catálogo real sin modificar el carrito", async () => {
    const id = await session();
    const db = getDb();
    const candidates = (await new PostgresCatalogBrowse(db).list({ text: "monitor" }))
      .filter(({ available }) => available > 0).slice(0, 2);
    expect(candidates).toHaveLength(2);
    const expectedProducts = candidates.map(({ id, currentPrice, available }) => expect.objectContaining({
      id, currentPrice, available, specs: expect.arrayContaining([expect.objectContaining({ name: expect.any(String) })]),
    }));
    const cart = await new PostgresCheckout(db).add(id, candidates[0].id, 1);
    const model = new FakeAiModel(undefined, undefined, async (tools) => {
      if (!tools.comparar_productos) return {
        tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [],
      };
      expect(tools).not.toHaveProperty("agregar_al_carrito");
      expect(await tools.comparar_productos.execute({
        productoIds: [...candidates.map(({ id }) => id), "MN-NO-EXISTE"],
      })).toEqual(expectedProducts);
      return { faltaTipoDeProducto: false };
    });
    vi.spyOn(GeminiModel.prototype, "structuredChat").mockImplementation((call) => model.structuredChat(call));

    const response = await POST(new NextRequest("http://localhost/api/compras", {
      method: "POST",
      headers: { cookie: "mercanova_session=" + id, "content-type": "application/json" },
      body: JSON.stringify({ action: "chat", message: "Compará estos monitores por precio y stock" }),
    }));
    const events: ChatEvent[] = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));

    expect(response.status).toBe(200);
    expect(events.find(({ type }) => type === "comparison")).toEqual({ type: "comparison", products: expectedProducts });
    expect(events.at(-1)).toMatchObject({
      type: "done", reply: expect.stringContaining("No encontré todos los productos solicitados"), cart,
    });
    expect(await new PostgresCheckout(db).read(id)).toEqual(cart);
    expect(await new PostgresConversations(db).readToolCalls(id)).toMatchObject([
      { tool: "comparar_productos", arguments: { productoIds: 3 }, result: { count: 2 }, turnCommitted: true },
    ]);
  });

  it("consulta, cambia y quita productos del mismo carrito que usa la tienda", async () => {
    const id = await session();
    const [product] = (await new PostgresCatalogSearch(getDb()).search({ text: "monitor" }))
      .filter(({ available }) => available >= 2);
    const url = "http://localhost/api/compras";
    const headers = { cookie: "mercanova_session=" + id, "content-type": "application/json" };
    const post = (body: Record<string, string | number>) => POST(new NextRequest(url, {
      method: "POST", headers, body: JSON.stringify(body),
    }));
    expect((await post({ action: "add", productId: product.id, quantity: 1 })).status).toBe(200);

    const cases = [
      { intent: "ver", tool: "ver_carrito", message: "¿Qué tengo en mi carrito?", quantity: 1 },
      { intent: "cambiar", tool: "cambiar_cantidad_carrito", message: "Dejá dos monitores en mi carrito", quantity: 2 },
      { intent: "quitar", tool: "quitar_del_carrito", message: "Quitá el monitor de mi carrito", quantity: 0 },
    ];
    for (const { intent, tool, message, quantity } of cases) {
      const model = new FakeAiModel(undefined, undefined, async (tools) => {
        if (Object.keys(tools).length === 0) {
          return { tipoProducto: null, uso: null, presupuestoMaximo: null, faltantes: ["tipoProducto"], accionCarrito: intent };
        }
        expect(Object.keys(tools).sort()).toEqual([...new Set(["ver_carrito", tool])].sort());
        expect(await tools.ver_carrito.execute({})).toMatchObject({ items: [{ productId: product.id }] });
        if (intent === "cambiar") {
          await expect(tools[tool].execute({ productoId: product.id, cantidad: 0 })).rejects.toThrow();
          expect(await tools[tool].execute({ productoId: product.id, cantidad: 2 })).toEqual({ aceptado: true });
        }
        if (intent === "quitar") {
          expect(await tools[tool].execute({ productoId: "NO-EXISTE" })).toMatchObject({ aceptado: false });
          expect(await tools[tool].execute({ productoId: product.id })).toEqual({ aceptado: true });
        }
        return { faltaTipoDeProducto: false };
      });
      vi.spyOn(GeminiModel.prototype, "structuredChat").mockImplementation((call) => model.structuredChat(call));
      const response = await post({ action: "chat", message });
      const event = JSON.parse((await response.text()).trim().split("\n").at(-1)!);

      const items = quantity > 0 ? [{ productId: product.id, quantity }] : [];
      expect(event).toMatchObject({ type: "done", cart: { items } });
      if (intent === "ver") expect(event.reply).toContain(product.name);
      const store = await GET(new NextRequest(url, { headers }));
      expect(await store.json()).toMatchObject({ cart: { items } });
    }
  });

  it("avisa si la cantidad solicitada supera el stock y conserva el carrito", async () => {
    const id = await session();
    const [product] = await new PostgresCatalogSearch(getDb()).search({ text: "monitor" });
    const checkout = new PostgresCheckout(getDb());
    const cart = await checkout.add(id, product.id, 1);
    const model = new FakeAiModel(undefined, undefined, async (tools) => {
      if (Object.keys(tools).length === 0) {
        return { tipoProducto: null, uso: null, presupuestoMaximo: null, faltantes: [], accionCarrito: "cambiar" };
      }
      await tools.ver_carrito.execute({});
      await tools.cambiar_cantidad_carrito.execute({ productoId: product.id, cantidad: product.available + 1 });
      return { faltaTipoDeProducto: false };
    });
    vi.spyOn(GeminiModel.prototype, "structuredChat").mockImplementation((call) => model.structuredChat(call));
    const response = await POST(new NextRequest("http://localhost/api/compras", {
      method: "POST",
      headers: { cookie: "mercanova_session=" + id, "content-type": "application/json" },
      body: JSON.stringify({ action: "chat", message: "Aumentá la cantidad del monitor" }),
    }));
    const event = JSON.parse((await response.text()).trim().split("\n").at(-1)!);

    expect(event).toMatchObject({ type: "error", code: "STOCK_INSUFICIENTE", message: expect.stringMatching(/no hay stock/i) });
    expect(await checkout.read(id)).toEqual(cart);
  });

  it("informa la cuota agotada y no aplica un agregado preparado ni altera el historial", async () => {
    const id = await session();
    const [product] = await new PostgresCatalogSearch(getDb()).search({ text: "monitor" });
    const model = new FakeAiModel(undefined, undefined, async (tools) => {
      if (!tools.buscar_productos) return {
        tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [], accionCarrito: "agregar",
      };
      await tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
      expect(await tools.agregar_al_carrito.execute({ productoId: product.id, cantidad: 1 }))
        .toEqual({ aceptado: true });
      throw new AiError("IA_CUOTA", "Gemini alcanzó su límite de cuota. Probá de nuevo más tarde.");
    });
    vi.spyOn(GeminiModel.prototype, "structuredChat").mockImplementation((call) => model.structuredChat(call));
    vi.spyOn(GeminiModel.prototype, "embed").mockResolvedValue([]);
    const url = "http://localhost/api/compras";
    const cookie = "mercanova_session=" + id;
    const response = await POST(new NextRequest(url, { method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "chat", message: "Agregá un monitor" }) }));
    const event = JSON.parse((await response.text()).trim().split("\n").at(-1)!);
    expect(event).toMatchObject({ type: "error", code: "IA_CUOTA", message: expect.stringContaining("cuota") });
    const store = await GET(new NextRequest(url, { headers: { cookie } }));
    expect(await store.json()).toMatchObject({ cart: EMPTY_CART, history: [] });
  });

  it("transmite eventos antes de terminar, limita el contexto y recupera la conversación por cookie", async () => {
    const id = await session();
    const other = await session();
    const db = getDb();
    const storage = new PostgresConversations(db);
    const message = "Buscá un monitor";
    for (let i = 0; i < HISTORY_WINDOW / 2 + 2; i++) {
      await storage.append(id, "Consulta " + i, "Respuesta " + i);
    }
    let resume!: () => void;
    const waiting = new Promise<void>((resolve) => { resume = resolve; });
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba un chat sin tools"); },
      async structuredChat<T>(call: StructuredChat<T>): Promise<T> {
        if (Object.keys(call.tools).length === 0) {
          expect(call.messages).toHaveLength(HISTORY_WINDOW + 1);
          return call.output.parse({ tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [] });
        }
        expect(call.stream).toBe(true);
        expect(call.messages).toHaveLength(HISTORY_WINDOW + 1);
        expect(call.messages[0]?.content).toBe("Consulta 2");
        expect(call.messages.at(-1)?.content).toBe("Buscá un monitor");
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
        await waiting;
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };
    const response = chatResponse({ message, sessionId: id, signal: new AbortController().signal }, {
      model,
      catalog: { async search() { return []; } },
      conversations: storage,
      saveTurn: (turn) => saveShoppingTurn(id, message, turn, new PostgresCheckout(db), storage),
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

  it("permite reintentar un agregado sin duplicarlo si falla el guardado de la conversación", async () => {
    const id = await session();
    const [product] = await new PostgresCatalogSearch(getDb()).search({ text: "monitor" });
    expect(product).toBeDefined();
    const model = new FakeAiModel(undefined, undefined, async (tools) => {
      if (!tools.buscar_productos) return {
        tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [], accionCarrito: "agregar",
      };
      await tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
      expect(await tools.agregar_al_carrito.execute({ productoId: product.id, cantidad: 1 }))
        .toEqual({ aceptado: true });
      return { faltaTipoDeProducto: false };
    });
    vi.spyOn(GeminiModel.prototype, "structuredChat").mockImplementation((call) => model.structuredChat(call));
    vi.spyOn(GeminiModel.prototype, "embed").mockResolvedValue([]);
    vi.spyOn(PostgresConversations.prototype, "append").mockRejectedValueOnce(new Error("Falló el guardado"));

    const url = "http://localhost/api/compras";
    const cookie = "mercanova_session=" + id;
    const message = "Agregá un monitor";
    async function send() {
      const response = await POST(new NextRequest(url, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ action: "chat", message }),
      }));
      expect(response.status).toBe(200);
      return JSON.parse((await response.text()).trim().split("\n").at(-1)!) as ChatEvent;
    }
    async function readStore() {
      const response = await GET(new NextRequest(url, { headers: { cookie } }));
      expect(response.status).toBe(200);
      return response.json();
    }

    expect(await send()).toMatchObject({ type: "error" });
    expect(await readStore()).toMatchObject({ cart: EMPTY_CART, history: [] });

    expect(await send()).toMatchObject({ type: "done" });
    const traces = await new PostgresConversations(getDb()).readToolCalls(id);
    expect(traces).toEqual([
      expect.objectContaining({ tool: "buscar_productos", arguments: { texto: "redactado", precioMaximo: null },
        result: { count: expect.any(Number) }, durationMs: expect.any(Number), turnCommitted: false }),
      expect.objectContaining({ tool: "agregar_al_carrito", arguments: { productoId: "redactado", cantidad: 1 },
        result: { accepted: true }, turnCommitted: false }),
      expect.objectContaining({ tool: "buscar_productos", turnCommitted: true }),
      expect.objectContaining({ tool: "agregar_al_carrito", turnCommitted: true }),
    ]);
    expect(JSON.stringify(traces)).not.toContain("monitor");
    expect(await readStore()).toMatchObject({
      cart: { items: [{ productId: product.id, quantity: 1 }] },
      history: [{ role: "user", content: message }, { role: "assistant" }],
    });
  });
});
