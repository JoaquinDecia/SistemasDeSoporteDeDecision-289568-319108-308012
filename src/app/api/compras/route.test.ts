import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as getOrders } from "./ordenes/route";
import { GET, POST } from "./route";

function post(body: string, contentType = "application/json") {
  return POST(new NextRequest("https://localhost/api/compras", {
    method: "POST", body, headers: { "content-type": contentType },
  }));
}

describe("validación de las rutas de compras", () => {
  it("rechaza tipos de contenido que solo empiezan con application/json", async () => {
    const response = await post("{}", "application/json-otro");
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({
      code: "FORMATO_INVALIDO", error: "La solicitud debe estar en JSON.",
    });
  });

  it.each([
    "{",
    JSON.stringify({ action: "add", productId: "producto", quantity: 0 }),
    JSON.stringify({ action: "confirm", cartToken: "a".repeat(64), deliveryMode: "courier" }),
    JSON.stringify({ action: "chat", message: "Monitor", quantity: 1 }),
  ])("rechaza los datos inválidos antes de operar sobre la sesión (%s)", async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "SOLICITUD_INVALIDA", error: expect.any(String) });
  });

  it("rechaza filtros repetidos en el catálogo", async () => {
    const response = await GET(new NextRequest("https://localhost/api/compras?maxPrice=20&maxPrice=30"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "SOLICITUD_INVALIDA", error: expect.any(String) });
  });

  it("rechaza parámetros de historial que la ruta no admite", async () => {
    const response = await getOrders(new NextRequest("https://localhost/api/compras/ordenes?otro=1"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "SOLICITUD_INVALIDA", error: expect.any(String) });
  });

  it("responde que el carrito está vacío al confirmar sin sesión", async () => {
    const response = await post(JSON.stringify({
      action: "confirm", cartToken: "a".repeat(64), deliveryMode: "pickup",
    }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "CARRITO_VACIO", error: "El carrito está vacío." });
  });
});
