import { NextResponse } from "next/server";
import type { ToolTrace } from "@/modules/asistente/application/tool-trace";
import { HISTORY_WINDOW, type ChatEvent, type Conversations } from "@/modules/asistente/application/conversation";
import { prepareShoppingChat, type AssistantCatalog, type ShoppingTurn } from "@/modules/asistente/application/shopping-chat";
import type { Cart } from "@/modules/ventas/application/checkout";
import { AiError, type ToolChatModel } from "@/shared/application/ai-models";
import { DomainError } from "@/shared/domain/domain-error";

export function chatResponse(
  input: { message: string; sessionId: string; signal: AbortSignal },
  services: {
    model: ToolChatModel;
    catalog: AssistantCatalog;
    conversations: Pick<Conversations, "read">;
    readCart?(): Promise<Cart>;
    saveTurn(turn: ShoppingTurn, traces: ToolTrace[]): Promise<Cart>;
    saveFailedTools?(traces: ToolTrace[]): Promise<void>;
  },
) {
  const encoder = new TextEncoder();
  const disconnect = new AbortController();
  const signal = AbortSignal.any([input.signal, disconnect.signal]);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function emit(event: ChatEvent) {
        if (!disconnect.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      const traces: ToolTrace[] = [];
      let committed = false;
      try {
        emit({ type: "status", message: "Preparando la respuesta…" });
        const history = await services.conversations.read(input.sessionId, HISTORY_WINDOW);
        const turn = await prepareShoppingChat(
          input.message, services.model, services.catalog, {
            history, emit, readCart: services.readCart, signal, recordTool: (trace) => traces.push(trace),
          },
        );
        const cart = await services.saveTurn(turn, traces);
        committed = true;
        emit({ type: "done", reply: turn.reply, cart });
      } catch (error) {
        if (!committed && traces.length > 0) {
          await services.saveFailedTools?.(traces).catch(() => console.warn("No se pudo persistir el registro de tools."));
        }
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
