import { describe, expect, it, vi } from "vitest";
import type { ToolChatModel } from "@/shared/application/ai-models";
import { prepareShoppingChat } from "./shopping-chat";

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
