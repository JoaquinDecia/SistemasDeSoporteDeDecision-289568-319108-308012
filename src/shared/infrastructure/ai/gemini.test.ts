import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { GeminiModel } from "./gemini";

describe("GeminiModel", () => {
  it("explica cómo configurar la clave antes de contactar al proveedor", async () => {
    const request = vi.fn<typeof fetch>();
    const model = new GeminiModel(" ", request);

    await expect(model.chat([{ role: "user", content: "Hola" }])).rejects.toMatchObject({
      code: "IA_SIN_CLAVE",
      message: expect.stringContaining("GEMINI_API_KEY"),
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("distingue los límites de cuota de otros errores del proveedor", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
      error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Exceeded quota" },
    }, { status: 429, headers: { "retry-after": "2" } }));
    const model = new GeminiModel("clave-de-prueba", request);

    await expect(model.embed(["catálogo"], "document")).rejects.toMatchObject({
      code: "IA_CUOTA",
      message: expect.stringContaining("cuota"),
      retryAfterMs: 2000,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("pide embeddings de 768 dimensiones con el propósito indicado", async () => {
    const vector = Array.from({ length: 768 }, () => 0.125);
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
      embeddings: [{ values: vector }, { values: vector }],
    }));
    const model = new GeminiModel("clave-de-prueba", request);

    await expect(model.embed(["monitor", "teclado"], "document")).resolves.toEqual([vector, vector]);
    const [, options] = request.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toMatchObject({
      requests: [{ outputDimensionality: 768, taskType: "RETRIEVAL_DOCUMENT" }, { outputDimensionality: 768, taskType: "RETRIEVAL_DOCUMENT" }],
    });
  });

  it("manda el audio al modelo y devuelve su transcripción", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "Busco un monitor" }] }, finishReason: "STOP" }],
    }));
    const model = new GeminiModel("clave-de-prueba", request);

    await expect(model.transcribe({
      data: new Uint8Array([1, 2, 3]),
      mediaType: "audio/wav",
    })).resolves.toBe("Busco un monitor");
    const [, options] = request.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toMatchObject({
      contents: [{ parts: [expect.anything(), { inlineData: { mimeType: "audio/wav", data: "AQID" } }] }],
    });
  });
  it("interpreta una respuesta estructurada a través del streaming del proveedor", async () => {
    function chunk(text: string, finishReason?: string) {
      return "data: " + JSON.stringify({
        candidates: [{ index: 0, content: { role: "model", parts: [{ text }] }, finishReason }],
      }) + "\n\n";
    }
    const body = chunk('{"faltaTipo') + chunk('DeProducto":true}', "STOP");
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(body, {
      headers: { "Content-Type": "text/event-stream" },
    }));
    const model = new GeminiModel("clave-de-prueba", request);
    await expect(model.structuredChat({
      system: "Probá la interpretación.",
      messages: [{ role: "user", content: "Hola" }],
      output: z.object({ faltaTipoDeProducto: z.boolean() }),
      tools: {},
      stream: true,
    })).resolves.toEqual({ faltaTipoDeProducto: true });
    expect(String(request.mock.calls[0]?.[0])).toContain("streamGenerateContent");
  });

  it("exige las herramientas de lectura en orden y luego permite cerrar con la salida estructurada", async () => {
    function answer(parts: object[]) {
      return Response.json({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] });
    }
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(answer([{ functionCall: { name: "buscar", args: {} }, thoughtSignature: "YnVzY2Fy" }]))
      .mockResolvedValueOnce(answer([{ functionCall: { name: "detalle", args: {} }, thoughtSignature: "ZGV0YWxsZQ==" }]))
      .mockResolvedValueOnce(answer([{ text: '{"listo":true}' }]));
    const model = new GeminiModel("clave-de-prueba", request);
    let found = false;

    await expect(model.structuredChat({
      system: "Consultá el catálogo y devolvé el resultado.",
      messages: [{ role: "user", content: "Buscá el monitor y consultá su detalle." }],
      output: z.object({ listo: z.boolean() }),
      tools: {
        buscar: { description: "Busca productos", inputSchema: z.object({}), required: () => true,
          async execute() { found = true; return { id: "MON-1" }; } },
        detalle: { description: "Lee el detalle", inputSchema: z.object({}), after: "buscar", required: () => found,
          async execute() { return { id: "MON-1", available: 2 }; } },
      },
    })).resolves.toEqual({ listo: true });

    const configuration = request.mock.calls.map(([, options]) =>
      JSON.parse(String(options?.body)).toolConfig?.functionCallingConfig);
    expect(request).toHaveBeenCalledTimes(3);
    expect(configuration.slice(0, 2)).toEqual([
      { mode: "ANY", allowedFunctionNames: ["buscar"] },
      { mode: "ANY", allowedFunctionNames: ["detalle"] },
    ]);
  });
});
