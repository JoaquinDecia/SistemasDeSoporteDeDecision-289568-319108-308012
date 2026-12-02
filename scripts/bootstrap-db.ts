import { migrate } from "drizzle-orm/postgres-js/migrator";
import { completeCatalogEmbeddings, importCatalog } from "@/modules/catalogo/infrastructure/seed/import-catalog";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";

async function bootstrap() {
  const db = getDb();
  await migrate(db, { migrationsFolder: "drizzle" });
  const imported = await importCatalog(db, "data/mercanova-dataset.xlsx");
  if (imported > 0) console.info(`Catálogo importado: ${imported} productos.`);

  const { generated, warning } = await completeCatalogEmbeddings(db, new GeminiModel());
  if (generated > 0) console.info(`Embeddings generados: ${generated}.`);
  if (warning) console.warn(`${warning} El catálogo sigue disponible con filtros.`);
}

void bootstrap()
  .catch((error: unknown) => {
    console.error("Falló la inicialización de la base:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
