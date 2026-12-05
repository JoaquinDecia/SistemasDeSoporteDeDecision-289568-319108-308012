import type { ChatEvent } from "@/modules/asistente/application/conversation";

export async function readChatStream(stream: ReadableStream<Uint8Array>, onEvent: (event: ChatEvent) => void) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let completed = false;
  function parse(line: string) {
    if (!line.trim()) return;
    let event: ChatEvent;
    try {
      event = JSON.parse(line) as ChatEvent;
    } catch {
      throw new Error("La respuesta del asistente no se pudo leer.");
    }
    if (!event || typeof event.type !== "string") throw new Error("La respuesta del asistente no se pudo leer.");
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "done") completed = true;
    onEvent(event);
  }
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (pending + decoder.decode(value, { stream: true })).split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) parse(line);
    }
    parse(pending + decoder.decode());
    if (!completed) throw new Error("La respuesta se interrumpió. Probá de nuevo.");
  } finally {
    if (!completed) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
