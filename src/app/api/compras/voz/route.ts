import { NextResponse } from "next/server";
import { AiError, type TranscriptionModel } from "@/shared/application/ai-models";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const supportedTypes = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/m4a", "audio/wav"]);
const headers = { "Cache-Control": "no-store" };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers });
}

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
  if (!mediaType || !supportedTypes.has(mediaType)) return fail("El formato de audio no es compatible.", 415);
  const sizeMessage = "La grabación es demasiado grande. Probá con una consulta más breve.";
  if (Number(request.headers.get("content-length")) > MAX_AUDIO_BYTES) return fail(sizeMessage, 413);
  if (!request.body) return fail("La grabación está vacía. Probá de nuevo.", 400);

  try {
    const data = await readAudio(request.body);
    if (!data) return fail(sizeMessage, 413);
    if (!data.byteLength) return fail("La grabación está vacía. Probá de nuevo.", 400);

    const transcription: TranscriptionModel = new GeminiModel();
    const text = (await transcription.transcribe({ data, mediaType: mediaType === "audio/mp4" ? "audio/m4a" : mediaType })).trim();
    if (!text) return fail("No se detectó voz en la grabación. Probá de nuevo.", 422);
    if (text.length > 1000) return fail("La transcripción es demasiado larga. Grabá una consulta más breve.", 422);
    return NextResponse.json({ text }, { headers });
  } catch (error) {
    if (error instanceof AiError) return fail(error.message, error.code === "IA_CUOTA" ? 429 : 503);
    return fail("No se pudo transcribir el audio. Probá de nuevo.", 500);
  }
}
