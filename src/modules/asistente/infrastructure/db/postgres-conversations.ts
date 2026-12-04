import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Conversations } from "@/modules/asistente/application/conversation";
import { toolTraceSchema, type ToolTrace } from "@/modules/asistente/application/tool-trace";
import type { ChatMessage } from "@/shared/application/ai-models";
import type { Database, DatabaseTransaction } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { conversations, messages } from "./schema";

const partSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("tool-trace"), trace: toolTraceSchema }),
]);
const partsSchema = z.array(partSchema);

export class PostgresConversations implements Conversations {
  constructor(private readonly db: Database | DatabaseTransaction) {}

  async read(sessionId: string, limit?: number): Promise<ChatMessage[]> {
    const query = this.db.select({ role: messages.role, parts: messages.parts })
      .from(messages).innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(and(eq(conversations.sessionId, sessionId), inArray(messages.role, ["user", "assistant"])))
      .orderBy(desc(messages.createdAt), desc(messages.id));
    const rows = await (limit === undefined ? query : query.limit(limit));
    return rows.reverse().flatMap(({ role, parts }) => {
      const parsed = partsSchema.safeParse(parts);
      if (!parsed.success || (role !== "user" && role !== "assistant")) return [];
      return [{ role, content: parsed.data.flatMap((part) => part.type === "text" ? [part.text] : []).join("") }];
    });
  }

  async readToolCalls(sessionId: string) {
    const rows = await this.db.select({ role: messages.role, parts: messages.parts, conversationId: conversations.id })
      .from(messages).innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(eq(conversations.sessionId, sessionId)).orderBy(messages.createdAt, messages.id);
    return rows.flatMap(({ role, parts, conversationId }) => {
      const parsed = partsSchema.safeParse(parts);
      return parsed.success ? parsed.data.flatMap((part) => part.type === "tool-trace"
        ? [{ ...part.trace, conversationId, turnCommitted: role === "assistant" }] : []) : [];
    });
  }

  async append(sessionId: string, user: string, assistant: string, traces: ToolTrace[] = []) {
    await this.db.transaction(async (tx) => {
      const { conversationId, now } = await lockConversation(tx, sessionId);
      await tx.insert(messages).values([
        { conversationId, role: "user", parts: [{ type: "text", text: user }], createdAt: new Date(now) },
        { conversationId, role: "assistant",
          parts: [{ type: "text", text: assistant }, ...traceParts(traces)], createdAt: new Date(now + 1) },
      ]);
      await tx.update(conversations).set({ updatedAt: new Date(now + 1) }).where(eq(conversations.id, conversationId));
    });
  }

  async recordFailedToolCalls(sessionId: string, traces: ToolTrace[]) {
    if (!traces.length) return;
    await this.db.transaction(async (tx) => {
      const { conversationId, now } = await lockConversation(tx, sessionId);
      await tx.insert(messages).values({ conversationId, role: "system", parts: traceParts(traces), createdAt: new Date(now) });
      await tx.update(conversations).set({ updatedAt: new Date(now) }).where(eq(conversations.id, conversationId));
    });
  }
}

function traceParts(traces: ToolTrace[]) {
  return traces.map((trace) => ({ type: "tool-trace", trace }));
}

async function lockConversation(tx: DatabaseTransaction, sessionId: string) {
  // Serializa los turnos sin bloquear referencias a la sesión desde el carrito.
  const [session] = await tx.select({ id: sessions.id }).from(sessions)
    .where(eq(sessions.id, sessionId)).for("no key update");
  if (!session) throw new Error("No se encontró la sesión de la conversación.");
  const [existing] = await tx.select({ id: conversations.id }).from(conversations)
    .where(eq(conversations.sessionId, sessionId)).limit(1);
  const [conversation] = existing ? [existing] :
    await tx.insert(conversations).values({ sessionId }).returning({ id: conversations.id });
  const [last] = await tx.select({ createdAt: messages.createdAt }).from(messages)
    .where(eq(messages.conversationId, conversation.id)).orderBy(desc(messages.createdAt)).limit(1);
  return { conversationId: conversation.id, now: Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1) };
}
