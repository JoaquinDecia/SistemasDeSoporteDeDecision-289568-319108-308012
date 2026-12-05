import { describe, expect, it } from "vitest";
import type { ChatEvent } from "@/modules/asistente/application/conversation";
import { EMPTY_CART } from "@/modules/ventas/application/checkout";
import { readChatStream } from "./chat-stream";

function chunks(...events: ChatEvent[]) {
  const bytes = new TextEncoder().encode(events.map((event) => JSON.stringify(event)).join("\n"));
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
}

describe("lector del chat en streaming", () => {
  it("reconstruye mensajes fragmentados y caracteres UTF-8", async () => {
    const events: ChatEvent[] = [
      { type: "status", message: "Buscando en el catálogo…" },
      { type: "done", reply: "Listo.", cart: EMPTY_CART },
    ];
    const received: ChatEvent[] = [];
    await readChatStream(chunks(...events), (event) => received.push(event));
    expect(received).toEqual(events);
  });

  it("no toma un stream interrumpido como una respuesta exitosa", async () => {
    await expect(readChatStream(chunks({ type: "status", message: "Buscando…" }), () => {}))
      .rejects.toThrow("La respuesta se interrumpió");
  });

  it("describe una respuesta ilegible sin mostrar un error del parser", async () => {
    const stream = new Response("<html>Offline</html>").body!;
    await expect(readChatStream(stream, () => {})).rejects.toThrow("La respuesta del asistente no se pudo leer.");
  });
});
