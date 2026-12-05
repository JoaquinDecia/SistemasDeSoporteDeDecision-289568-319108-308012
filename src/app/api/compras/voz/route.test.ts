import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError } from "@/shared/application/ai-models";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { POST } from "./route";

function upload(data: Uint8Array<ArrayBuffer>, mediaType = "audio/webm;codecs=opus") {
  return POST(new Request("http://localhost/api/compras/voz", {
    method: "POST", body: data, headers: { "content-type": mediaType },
  }));
}

afterEach(() => vi.restoreAllMocks());

describe("transcripción de la consulta", () => {
  it("devuelve el texto del puerto de transcripción", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const model = vi.spyOn(GeminiModel.prototype, "transcribe").mockResolvedValue("  Busco un monitor  ");

    const response = await upload(bytes);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "Busco un monitor" });
    expect(model).toHaveBeenCalledWith({ data: bytes, mediaType: "audio/webm" });
  });

  it("normaliza el audio MP4 del navegador al tipo M4A del proveedor", async () => {
    const model = vi.spyOn(GeminiModel.prototype, "transcribe").mockResolvedValue("Monitor");

    expect((await upload(new Uint8Array([1]), "audio/mp4")).status).toBe(200);
    expect(model).toHaveBeenCalledWith({ data: new Uint8Array([1]), mediaType: "audio/m4a" });
  });

  it("rechaza audio vacío, formato inválido o más de dos MiB antes de usar el modelo", async () => {
    const model = vi.spyOn(GeminiModel.prototype, "transcribe");

    expect((await upload(new Uint8Array(0))).status).toBe(400);
    expect((await upload(new Uint8Array([1]), "application/json")).status).toBe(415);
    expect((await upload(new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect(model).not.toHaveBeenCalled();
  });

  it("distingue una grabación sin voz de un fallo de Gemini", async () => {
    vi.spyOn(GeminiModel.prototype, "transcribe").mockResolvedValueOnce(" ")
      .mockRejectedValueOnce(new AiError("IA_NO_DISPONIBLE", "Gemini no está disponible."));

    const silent = await upload(new Uint8Array([1]));
    expect(silent.status).toBe(422);
    expect(await silent.json()).toMatchObject({ code: "AUDIO_SIN_VOZ", error: expect.stringMatching(/voz/) });
    const failed = await upload(new Uint8Array([1]));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ code: "IA_NO_DISPONIBLE", error: expect.stringMatching(/Gemini/) });
  });
});
