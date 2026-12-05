import { describe, expect, it, vi } from "vitest";
import type { ToolChatModel } from "@/shared/application/ai-models";
import { prepareShoppingChat } from "./shopping-chat";

describe("casos límite del asistente", () => {
  const product = { id: "MN-MON-1234", name: "Monitor buscado", currentPrice: "150.00", currency: "USD", available: 0 };
  const substitute = { ...product, id: "MN-MON-5678", name: "Monitor sustituto", available: 3 };
  const intent = { tipoProducto: "monitor", uso: null, presupuestoMaximo: 210, faltantes: [],
    referenciaExacta: product.id, fueraDeAlcance: false, categoria: "Monitors", marca: "Flux" };

  function interpreted(value: Record<string, unknown>) {
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        expect(call.tools).toEqual({});
        return call.output.parse(value);
      },
    };
    return model;
  }

  it("no sustituye silenciosamente una referencia inexistente por una búsqueda aproximada", async () => {
    const catalog = { search: vi.fn(async () => [substitute]), exact: vi.fn(async () => null) };

    const turn = await prepareShoppingChat("Buscá el MN-MON-1234", interpreted(intent), catalog);
    expect(turn.reply).toMatch(/no encontré/i);
    expect(catalog.exact).toHaveBeenCalledWith(product.id);
    expect(catalog.search).not.toHaveBeenCalled();
  });

  it("pide el SKU o ID cuando varios productos comparten el nombre", async () => {
    const search = vi.fn(async () => []);
    const catalog = {
      search,
      exact: async () => ({
        kind: "ambiguous" as const,
        candidates: [{ id: "P-1", sku: "SKU-1" }, { id: "P-2", sku: "SKU-2" }],
      }),
    };

    const turn = await prepareShoppingChat("Buscá el Monitor Uno", interpreted({
      ...intent, referenciaExacta: "Monitor Uno",
    }), catalog);

    expect(turn.reply).toContain("¿Cuál buscás?");
    expect(turn.reply).toContain("SKU-1 (P-1)");
    expect(turn.reply).toContain("SKU-2 (P-2)");
    expect(turn.change).toBeUndefined();
    expect(search).not.toHaveBeenCalled();
  });

  it("avisa cuando no hay stock y muestra sustitutos relacionados con disponibilidad real", async () => {
    const catalog = { search: vi.fn(async () => []), exact: async () => ({ ...product, kind: "match" as const, active: true }),
      alternatives: vi.fn(async () => [substitute]) };
    const emit = vi.fn();

    const turn = await prepareShoppingChat("¿Hay MN-MON-1234?", interpreted(intent), catalog,
      { emit, history: [], signal: new AbortController().signal });
    expect(turn.reply).toMatch(/agotado|sin stock/i);
    expect(catalog.alternatives).toHaveBeenCalledWith(product.id, {
      maxPrice: 210, category: "Monitors", brand: "Flux",
    });
    expect(emit).toHaveBeenCalledWith({ type: "products", products: [expect.objectContaining({ id: substitute.id, available: 3 })] });
  });

  it("explica el alcance de la tienda sin buscar si la consulta es ajena", async () => {
    const catalog = { search: vi.fn(async () => []) };
    const turn = await prepareShoppingChat("¿Cómo va a estar el tiempo?", interpreted({
      ...intent, tipoProducto: null, referenciaExacta: null, fueraDeAlcance: true,
    }), catalog);

    expect(turn.reply).toMatch(/solo puedo ayudarte/i);
    expect(catalog.search).not.toHaveBeenCalled();
  });
});

describe("comparación de productos", () => {
  it("devuelve una tabla con datos actuales y una conclusión sin cifras inventadas", async () => {
    const products = [
      { id: "MN-MON-1111", name: "Monitor Uno", currentPrice: "189.00", available: 0 },
      { id: "MN-MON-2222", name: "Monitor Dos", currentPrice: "199.00", available: 4 },
    ].map((item) => ({ ...item, currency: "USD", brand: "Marca", category: "Monitors",
      description: "Monitor IPS", recommendedFor: [], specs: [{ name: "panel", text: "IPS", number: null, unit: null }] }));
    const detail = vi.fn(async (id: string) => products.find((product) => product.id === id) ?? null);
    const emit = vi.fn();
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (!call.tools.buscar_productos) return call.output.parse({
          tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [],
        });
        expect(await call.tools.comparar_productos.execute({ productoIds: products.map(({id}) => id) })).toEqual(products);
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    const turn = await prepareShoppingChat("Compará los dos monitores por su ID", model,
      { search: async () => [], detail }, { history: [], emit, signal: new AbortController().signal });

    expect(emit).toHaveBeenCalledWith({ type: "comparison", products });
    expect(turn.reply).toContain("Monitor Dos");
    expect(turn.reply).not.toMatch(/189|199/);
  });

  it("compara los dos IDs solicitados aunque la interpretación no identifique un tipo de producto", async () => {
    const ids = ["MN-MON-1111", "MN-MON-2222"];
    const products = ids.map((id) => ({ id, name: id, currentPrice: "199.00", currency: "USD", available: 4,
      brand: "Marca", category: "Monitors", description: "Monitor IPS", recommendedFor: [], specs: [] }));
    const detail = vi.fn(async (id: string) => products.find((product) => product.id === id) ?? null);
    const search = vi.fn(async () => []);
    const exact = vi.fn(async () => null);
    const emit = vi.fn();
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (Object.keys(call.tools).length === 0) return call.output.parse({
          tipoProducto: null, uso: null, presupuestoMaximo: null, faltantes: ["tipoProducto"], referenciaExacta: ids[0],
        });
        expect(call.tools.comparar_productos.required?.()).toBe(true);
        expect(await call.tools.comparar_productos.execute({ productoIds: [ids[0], "MN-MON-9999"] })).toBeNull();
        expect(await call.tools.comparar_productos.execute({ productoIds: ids })).toEqual(products);
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    await prepareShoppingChat(`Compará ${ids.join(" y ")} por precio y stock`, model,
      { search, detail, exact }, { history: [], emit, signal: new AbortController().signal });

    expect(emit).toHaveBeenCalledWith({ type: "comparison", products });
    expect(detail.mock.calls).toEqual(ids.map((id) => [id]));
    expect(search).not.toHaveBeenCalled();
    expect(exact).not.toHaveBeenCalled();
  });

  it("recupera los IDs de la comparación anterior y responde cuál tiene más stock", async () => {
    const ids = ["MN-MON-1111", "MN-MON-2222"];
    const products = [
      { id: ids[0], name: "Monitor Uno", currentPrice: "199.00", available: 4 },
      { id: ids[1], name: "Monitor Dos", currentPrice: "189.00", available: 1 },
    ].map((product) => ({ ...product, currency: "USD", brand: "Marca", category: "Monitors",
      description: "Monitor IPS", recommendedFor: [], specs: [] }));
    const detail = vi.fn(async (id: string) => products.find((product) => product.id === id) ?? null);
    const emit = vi.fn();
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (Object.keys(call.tools).length === 0) return call.output.parse({
          tipoProducto: null, uso: null, presupuestoMaximo: null, faltantes: [],
        });
        expect(call.tools.comparar_productos.required?.()).toBe(true);
        await call.tools.comparar_productos.execute({ productoIds: ids });
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    const turn = await prepareShoppingChat("De esos dos, ¿cuál tiene más stock?", model, { search: async () => [], detail }, {
      history: [
        { role: "user", content: `Compará ${ids.join(" y ")} por precio.` },
        { role: "assistant", content: "Monitor Dos es la opción disponible más económica." },
      ],
      emit,
      signal: new AbortController().signal,
    });

    expect(detail.mock.calls).toEqual(ids.map((id) => [id]));
    expect(emit).toHaveBeenCalledWith({ type: "comparison", products });
    expect(turn.reply).toContain("Monitor Uno tiene más stock");
  });
});

describe("herramientas de lectura", () => {
  it.each([true, false])("descarta una referencia incompatible aunque consulte el detalle primero: %s", async (detailFirst) => {
    const product = { id: "MN-SSD-0004", name: "SSD", currentPrice: "149.00", currency: "USD", available: 3, active: true };
    const search = vi.fn(async () => []);
    const detail = async () => ({
      ...product, brand: "Original", category: "Storage", description: "SSD", specs: [], recommendedFor: [],
    });
    const catalog = { search, detail, exact: async () => ({ ...product, kind: "match" as const }) };
    const emit = vi.fn();
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (!call.tools.buscar_productos) return call.output.parse({
          tipoProducto: "SSD", uso: null, presupuestoMaximo: 200, faltantes: [], referenciaExacta: product.id,
        });
        const readDetail = () => call.tools.ver_detalle_producto.execute({ productoId: product.id });
        if (detailFirst) expect(await readDetail()).toBeNull();
        await call.tools.buscar_productos.execute({ texto: "SSD", precioMaximo: 300, categoria: "Monitors", marca: "Otra" });
        if (!detailFirst) expect(await readDetail()).toBeNull();
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    const turn = await prepareShoppingChat("Buscá MN-SSD-0004 en monitores de Otra hasta USD 200", model, catalog, {
      history: [], emit, signal: new AbortController().signal,
    });

    expect(search).toHaveBeenCalledWith({
      productId: product.id, maxPrice: 200, category: "Monitors", brand: "Otra",
    });
    expect(turn.reply).toMatch(/no encontré productos disponibles/i);
    expect(emit.mock.calls.filter(([event]) => event.type === "products")).toEqual([
      [{ type: "products", products: [] }],
    ]);
  });

  it("acepta el SKU original para consultar el detalle exacto después de validar sus filtros", async () => {
    const product = { id: "MN-MON-1234", name: "Monitor Uno", currentPrice: "149.00", currency: "USD", available: 3,
      brand: "Flux", category: "Monitors", description: "Monitor IPS", specs: [], recommendedFor: [] };
    const search = vi.fn(async () => [product]);
    const catalog = { search, detail: async () => product,
      exact: async () => ({ ...product, kind: "match" as const, active: true }) };
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (!call.tools.buscar_productos) return call.output.parse({
          tipoProducto: "monitor", uso: null, presupuestoMaximo: 200, faltantes: [],
          referenciaExacta: "MON-10000", categoria: "Monitors", marca: "Flux",
        });
        expect(call.tools.ver_detalle_producto.after).toBe("buscar_productos");
        expect(call.tools.ver_detalle_producto.required?.()).toBe(false);
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
        expect(call.tools.ver_detalle_producto.required?.()).toBe(true);
        expect(await call.tools.ver_detalle_producto.execute({ productoId: "OTRO" })).toBeNull();
        expect(await call.tools.ver_detalle_producto.execute({ productoId: "mon-10000" })).toEqual(product);
        expect(await call.tools.ver_detalle_producto.execute({ productoId: product.id })).toEqual(product);
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    await prepareShoppingChat("Buscá el monitor MON-10000 de Flux hasta USD 200", model, catalog);

    expect(search).toHaveBeenCalledWith({
      productId: product.id, maxPrice: 200, category: "Monitors", brand: "Flux",
    });
  });

  it("avisa cuando el catálogo no respalda el uso específico de una recomendación", async () => {
    const product = { id: "P-1", name: "Monitor Uno", currentPrice: "149.00", currency: "USD", available: 3,
      brand: "Uno", category: "Monitors", description: "Monitor IPS", specs: [], recommendedFor: ["office work"] };
    const catalog = { search: async () => [product], detail: async () => product };
    const emit = vi.fn();
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (!call.tools.buscar_productos) return call.output.parse({
          tipoProducto: "monitor", uso: "arquitectura BIM con Archicad", usoEnIngles: "BIM architecture with Archicad",
          presupuestoMaximo: 200, faltantes: [],
        });
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: 200 });
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    await prepareShoppingChat("Monitor para arquitectura BIM con Archicad hasta USD 200", model, catalog, {
      history: [], emit, signal: new AbortController().signal,
    });

    expect(emit).toHaveBeenCalledWith({ type: "products", products: [expect.objectContaining({
      id: "P-1", reason: expect.stringMatching(/dentro de tu presupuesto.*catálogo no confirma.*Archicad/),
    })] });
  });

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
          tipoProducto: "monitor", uso: "trabajo de oficina", usoEnIngles: "Office work", presupuestoMaximo: 200, faltantes: [],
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
      id: "P-1", available: 3, currentPrice: "149.00", reason: expect.stringContaining("El catálogo lo recomienda para office work"),
    })] });
  });
});

describe("interpretación de la consulta", () => {
  it("ofrece herramientas de búsqueda sin habilitar mutaciones en una consulta informativa", async () => {
    const model: ToolChatModel = {
      async chat() { throw new Error("No se esperaba texto libre"); },
      async structuredChat(call) {
        if (Object.keys(call.tools).length === 0) {
          return call.output.parse({ tipoProducto: "monitor", uso: null, presupuestoMaximo: null, faltantes: [] });
        }
        expect(Object.keys(call.tools)).toEqual(["buscar_productos"]);
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    await prepareShoppingChat("¿Qué monitores venden?", model, { search: async () => [] });
  });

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
    expect(turn.change).toBeUndefined();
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
        expect(call.tools.buscar_productos.required?.()).toBe(true);
        await call.tools.buscar_productos.execute({ texto: "monitor", precioMaximo: null });
        return call.output.parse({ faltaTipoDeProducto: false });
      },
    };

    const turn = await prepareShoppingChat("Buscá un monitor", model, { search });

    expect(search).toHaveBeenCalledOnce();
    expect(turn.reply).not.toContain("?");
  });
});
