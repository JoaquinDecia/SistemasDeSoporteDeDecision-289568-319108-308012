import { NextResponse } from "next/server";
import { HISTORY_WINDOW, type ChatEvent, type Conversations } from "@/modules/asistente/application/conversation";
import { runShoppingChat } from "@/modules/asistente/application/shopping-chat";
import type { CatalogSearch } from "@/modules/catalogo/application/search-products";
import type { Checkout } from "@/modules/ventas/application/checkout";
import { AiError, type ToolChatModel } from "@/shared/application/ai-models";
import { DomainError } from "@/shared/domain/domain-error";

export function chatResponse(
  input: { message: string; sessionId: string; signal: AbortSignal },
  services: { model: ToolChatModel; catalog: CatalogSearch; checkout: Checkout; conversations: Conversations },
) {
  const encoder = new TextEncoder();
  const disconnect = new AbortController();
  const signal = AbortSignal.any([input.signal, disconnect.signal]);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function emit(event: ChatEvent) {
        if (!disconnect.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      try {
        emit({ type: "status", message: "Preparando la respuesta…" });
        const history = await services.conversations.read(input.sessionId, HISTORY_WINDOW);
        const result = await runShoppingChat(
          input.message, input.sessionId, services.model, services.catalog, services.checkout, { history, emit, signal },
        );
        await services.conversations.append(input.sessionId, input.message, result.reply);
        emit({ type: "done", reply: result.reply, cart: result.cart });
      } catch (error) {
        const message = error instanceof AiError || error instanceof DomainError
          ? error.message : "No se pudo completar la conversación. Probá de nuevo.";
        emit({ type: "error", message });
      } finally {
        if (!disconnect.signal.aborted) controller.close();
      }
    },
    cancel() { disconnect.abort(); },
  });
  return new NextResponse(stream, { headers: {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Accel-Buffering": "no",
  } });
}
