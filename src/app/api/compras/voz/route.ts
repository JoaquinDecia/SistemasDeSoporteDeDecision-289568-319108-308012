import { NextResponse } from "next/server";
import type { TranscriptionModel } from "@/shared/application/ai-models";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { apiError, unexpectedResponse } from "../api-error";
import { isValidRecording } from "./recording";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const supportedTypes = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/m4a", "audio/wav"]);
const headers = { "Cache-Control": "no-store" };

const sizeMessage = "La grabación es demasiado grande. Probá con una consulta más breve.";
const emptyMessage = "La grabación está vacía. Probá de nuevo.";

async function readAudio(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return new Uint8Array(Buffer.concat(chunks, size));
      size += value.byteLength;
      if (size > MAX_AUDIO_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (!mediaType || !supportedTypes.has(mediaType)) {
    return apiError(415, "FORMATO_INVALIDO", "El formato de audio no es compatible.");
  }
  if (Number(request.headers.get("content-length")) > MAX_AUDIO_BYTES) return apiError(413, "AUDIO_DEMASIADO_GRANDE", sizeMessage);
  if (!request.body) return apiError(400, "AUDIO_VACIO", emptyMessage);

  try {
    const data = await readAudio(request.body);
    if (!data) return apiError(413, "AUDIO_DEMASIADO_GRANDE", sizeMessage);
    if (!data.byteLength) return apiError(400, "AUDIO_VACIO", emptyMessage);
    if (!await isValidRecording(data, mediaType)) {
      return apiError(422, "AUDIO_INVALIDO", "No se pudo leer la grabación. Grabá de nuevo en un formato de audio compatible.");
    }

    const transcription: TranscriptionModel = new GeminiModel();
    const text = (await transcription.transcribe({ data, mediaType: mediaType === "audio/mp4" ? "audio/m4a" : mediaType })).trim();
    if (!text) return apiError(422, "AUDIO_SIN_VOZ", "No se detectó voz en la grabación. Probá de nuevo.");
    if (text.length > 1000) {
      return apiError(422, "TRANSCRIPCION_DEMASIADO_LARGA", "La transcripción es demasiado larga. Grabá una consulta más breve.");
    }
    return NextResponse.json({ text }, { headers });
  } catch (error) {
    return unexpectedResponse(error, "No se pudo transcribir el audio. Probá de nuevo.");
  }
}
