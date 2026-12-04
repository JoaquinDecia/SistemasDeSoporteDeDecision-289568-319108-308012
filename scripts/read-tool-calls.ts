import { z } from "zod";
import { PostgresConversations } from "@/modules/asistente/infrastructure/db/postgres-conversations";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";

// Uso con DATABASE_URL configurada: npx tsx scripts/read-tool-calls.ts <id-de-sesión>
const session = z.uuid().safeParse(process.argv[2]);
if (!session.success) {
  console.error("Indicá el UUID de la sesión.");
  process.exitCode = 1;
} else {
  void new PostgresConversations(getDb()).readToolCalls(session.data)
    .then((traces) => console.log(JSON.stringify(traces, null, 2)))
    .catch(() => {
      console.error("No se pudo consultar el registro de herramientas.");
      process.exitCode = 1;
    })
    .finally(closeDb);
}
