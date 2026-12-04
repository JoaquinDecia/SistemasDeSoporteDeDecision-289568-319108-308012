import { describe, expect, it, vi } from "vitest";
import type { ToolChatModel } from "@/shared/application/ai-models";
import { prepareShoppingChat } from "./shopping-chat";

describe("herramientas de lectura", () => {
  it("lee el detalle y emite una tarjeta con precio, stock y motivo basados en el catálogo", async () => {
    const product = { id: "P-1", name: "Monitor Uno", currentPrice: "149.00", currency: "USD", available: 3,
      brand: "Uno", category: "Monitors", description: "Monitor IPS", specs: [], recommendedFor: ["office work"] };
    const detail = vi.fn(async (id: string) => id === product.id ? product : null);
    const catalog = { search: async () => [product], detail };
    const emit = vi.fn();
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (!call.tools.buscar_productos) return call.output.parse({
          tipoProducto: "monitor", uso: "office work", presupuestoMaximo: 200, faltantes: [],
        });
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: 200 });
        expect(await call.tools.ver_detalle_producto.execute({ productoId: product.id })).toEqual(product);
        expect(await call.tools.ver_detalle_producto.execute({ productoId: "NO-EXISTE" })).toBeNull();
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    await prepareShoppingChat("Monitor para oficina hasta 200 USD", model, catalog, {
      history: [], emit, signal: new AbortController().signal,
    });

    expect(detail).toHaveBeenCalledWith(product.id);
    expect(emit).toHaveBeenCalledWith({ type: "products", products: [expect.objectContaining({
      id: "P-1", available: 3, currentPrice: "149.00", reason: expect.stringContaining("office work"),
    })] });
  });
});

describe("interpretación de la consulta", () => {
  it("pide el dato faltante antes de permitir búsquedas o cambios del carrito", async () => {
    const search = vi.fn(async () => []);
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        expect(call.tools).toEqual({});
        return call.output.parse({
          tipoProducto: null, uso: "estudiar", presupuestoMaximo: null, faltantes: ["tipoProducto"],
        });
      },
    };

    const turn = await prepareShoppingChat("Necesito algo para estudiar", model, { search });

    expect(turn.reply).toMatch(/qué tipo de producto/i);
    expect(search).not.toHaveBeenCalled();
    expect(turn.addition).toBeUndefined();
  });

  it("busca sin preguntar presupuesto ni uso si el producto ya está claro", async () => {
    const search = vi.fn(async () => []);
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (Object.keys(call.tools).length === 0) {
          return call.output.parse({
            tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [],
          });
        }
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    const turn = await prepareShoppingChat("Buscá un monitor", model, { search });

    expect(search).toHaveBeenCalledOnce();
    expect(turn.reply).not.toContain("?");
  });
});
