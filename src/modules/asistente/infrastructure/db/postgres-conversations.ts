import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Conversations } from "@/modules/asistente/application/conversation";
import type { ChatMessage } from "@/shared/application/ai-models";
import type { Database, DatabaseTransaction } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { conversations, messages } from "./schema";

const textParts = z.array(z.object({ type: z.literal("text"), text: z.string() }));

export class PostgresConversations implements Conversations {
  constructor(private readonly db: Database | DatabaseTransaction) {}

  async read(sessionId: string, limit?: number): Promise<ChatMessage[]> {
    const query = this.db.select({ role: messages.role, parts: messages.parts })
      .from(messages).innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(eq(conversations.sessionId, sessionId))
      .orderBy(desc(messages.createdAt), desc(messages.id));
    const rows = await (limit === undefined ? query : query.limit(limit));
    return rows.reverse().flatMap(({ role, parts }) => {
      const parsed = textParts.safeParse(parts);
      if (!parsed.success || (role !== "user" && role !== "assistant")) return [];
      return [{ role, content: parsed.data.map(({ text }) => text).join("") }];
    });
  }

  async append(sessionId: string, user: string, assistant: string) {
    await this.db.transaction(async (tx) => {
      // Serializa los turnos y permite las referencias a la sesión desde el carrito.
      const [session] = await tx.select({ id: sessions.id }).from(sessions)
        .where(eq(sessions.id, sessionId)).for("no key update");
      if (!session) throw new Error("No se encontró la sesión de la conversación.");
      const [existing] = await tx.select({ id: conversations.id }).from(conversations)
        .where(eq(conversations.sessionId, sessionId)).limit(1);
      const [conversation] = existing ? [existing] :
        await tx.insert(conversations).values({ sessionId }).returning({ id: conversations.id });
      const [last] = await tx.select({ createdAt: messages.createdAt }).from(messages)
        .where(eq(messages.conversationId, conversation.id)).orderBy(desc(messages.createdAt)).limit(1);
      const now = Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1);
      await tx.insert(messages).values([
        { conversationId: conversation.id, role: "user", parts: [{ type: "text", text: user }], createdAt: new Date(now) },
        { conversationId: conversation.id, role: "assistant", parts: [{ type: "text", text: assistant }], createdAt: new Date(now + 1) },
      ]);
      await tx.update(conversations).set({ updatedAt: new Date(now + 1) }).where(eq(conversations.id, conversation.id));
    });
  }
}
