// Punto de entrada del esquema para Drizzle: cada contexto es dueño de sus tablas (decisión 34)
// y acá solo se re-exportan para el cliente y las migraciones.
export * from "./sessions.schema";
export * from "@/modules/catalogo/infrastructure/db/schema";
export * from "@/modules/ventas/infrastructure/db/schema";
export * from "@/modules/asistente/infrastructure/db/schema";
