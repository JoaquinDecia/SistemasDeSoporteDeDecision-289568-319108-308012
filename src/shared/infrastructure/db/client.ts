import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

let instance: Database | undefined;

// La conexión se crea al primer uso y no al importar, para que `next build`
// no requiera DATABASE_URL.
export function getDb(): Database {
  if (!instance) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("Falta la variable de entorno DATABASE_URL");
    }
    instance = drizzle(postgres(databaseUrl), { schema });
  }
  return instance;
}
