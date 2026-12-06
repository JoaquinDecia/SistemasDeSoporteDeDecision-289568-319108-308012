import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError } from "@/shared/application/ai-models";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { POST } from "./route";

function upload(data: Uint8Array<ArrayBuffer>, mediaType = "audio/webm;codecs=opus") {
  return POST(new Request("http://localhost/api/compras/voz", {
    method: "POST", body: data, headers: { "content-type": mediaType },
  }));
}

function fixture(name: string) {
  return new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
}

afterEach(() => vi.restoreAllMocks());

describe("transcripción de la consulta", () => {
  it.each([
    ["grabacion.webm", "audio/webm;codecs=opus", "audio/webm"],
    ["grabacion.ogg", "audio/ogg;codecs=opus", "audio/ogg"],
    ["grabacion.mp4", "audio/mp4", "audio/m4a"],
    ["grabacion.mp4", "audio/m4a", "audio/m4a"],
    ["grabacion.wav", "audio/wav", "audio/wav"],
  ])("transcribe %s recibido como %s", async (name, mediaType, providerType) => {
    const bytes = fixture(name);
    const model = vi.spyOn(GeminiModel.prototype, "transcribe").mockResolvedValue("  Busco un monitor  ");

    const response = await upload(bytes, mediaType);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "Busco un monitor" });
    expect(model).toHaveBeenCalledWith({ data: bytes, mediaType: providerType });
  });

  it("rechaza audio vacío, formato inválido o más de dos MiB antes de usar el modelo", async () => {
    const model = vi.spyOn(GeminiModel.prototype, "transcribe");

    expect((await upload(new Uint8Array(0))).status).toBe(400);
    expect((await upload(new Uint8Array([1]), "application/json")).status).toBe(415);
    expect((await upload(new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect(model).not.toHaveBeenCalled();
  });

  it.each([
    { description: "bytes ajenos al audio", bytes: new Uint8Array([1, 2, 3]), mediaType: "audio/webm" },
    { description: "una cabecera truncada", bytes: fixture("grabacion.webm").slice(0, 20), mediaType: "audio/webm" },
    { description: "un contenedor distinto del declarado", bytes: fixture("grabacion.wav"), mediaType: "audio/ogg" },
    { description: "un archivo sin pista de audio", bytes: fixture("video-sin-audio.mp4"), mediaType: "audio/mp4" },
  ])("rechaza $description antes de usar Gemini", async ({ bytes, mediaType }) => {
    const model = vi.spyOn(GeminiModel.prototype, "transcribe").mockResolvedValue("No debería transcribir");

    const response = await upload(bytes, mediaType);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "AUDIO_INVALIDO", error: expect.stringMatching(/audio/) });
    expect(model).not.toHaveBeenCalled();
  });

  it("distingue una grabación sin voz de un fallo de Gemini", async () => {
    vi.spyOn(GeminiModel.prototype, "transcribe").mockResolvedValueOnce(" ")
      .mockRejectedValueOnce(new AiError("IA_NO_DISPONIBLE", "Gemini no está disponible."));

    const bytes = fixture("grabacion.webm");
    const silent = await upload(bytes);
    expect(silent.status).toBe(422);
    expect(await silent.json()).toMatchObject({ code: "AUDIO_SIN_VOZ", error: expect.stringMatching(/voz/) });
    const failed = await upload(bytes);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ code: "IA_NO_DISPONIBLE", error: expect.stringMatching(/Gemini/) });
  });
});
