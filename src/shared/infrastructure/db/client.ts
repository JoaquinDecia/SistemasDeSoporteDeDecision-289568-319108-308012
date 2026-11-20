import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

let instance: Database | undefined;
let connection: ReturnType<typeof postgres> | undefined;

// La conexión se crea al primer uso y no al importar, para que `next build`
// no requiera DATABASE_URL.
export function getDb(): Database {
  if (!instance) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("Falta la variable de entorno DATABASE_URL");
    }
    connection = postgres(databaseUrl);
    instance = drizzle(connection, { schema });
  }
  return instance;
}

// Cierra la conexión (scripts y tests de integración).
export async function closeDb(): Promise<void> {
  await connection?.end();
  connection = undefined;
  instance = undefined;
}
