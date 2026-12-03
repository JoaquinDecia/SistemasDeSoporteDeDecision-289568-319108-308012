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
});
