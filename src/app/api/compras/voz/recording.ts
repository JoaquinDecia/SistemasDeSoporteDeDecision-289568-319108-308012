import { parseBuffer } from "music-metadata";

const containers = new Map([
  ["audio/webm", "EBML/webm"],
  ["audio/ogg", "Ogg"],
  ["audio/wav", "WAVE"],
]);

export async function isValidRecording(data: Uint8Array, mediaType: string): Promise<boolean> {
  try {
    const { format } = await parseBuffer(data, undefined, { duration: true, skipCovers: true });
    const { container, duration, hasAudio, hasVideo } = format;
    if (!container || !hasAudio || hasVideo || duration === undefined || !Number.isFinite(duration) || duration <= 0) {
      return false;
    }

    if (mediaType === "audio/mp4" || mediaType === "audio/m4a") {
      // El parser de MP4 devuelve las marcas del contenedor, que varían según el navegador.
      return String.fromCharCode(...data.subarray(4, 8)) === "ftyp";
    }
    return containers.get(mediaType) === container;
  } catch {
    return false;
  }
}
