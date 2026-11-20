import { pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

// Sesión anónima identificada por cookie (decisión 12). La usan Ventas y Asistente.
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});
