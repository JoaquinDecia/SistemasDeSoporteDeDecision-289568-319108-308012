import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { PostgresCatalogBrowse } from "@/modules/catalogo/infrastructure/db/catalog-browse";
import { PostgresCatalogSearch } from "@/modules/catalogo/infrastructure/db/catalog-search";
import { AiError } from "@/shared/application/ai-models";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { evaluateShoppingCase, evaluationCases } from "./shopping-evaluation";

const REQUEST_INTERVAL_MS = 4_500;
let nextRequestAt = 0;

const fetchForEvaluation: typeof fetch = async (input, init) => {
  const now = performance.now();
  const start = Math.max(now, nextRequestAt);
  nextRequestAt = start + REQUEST_INTERVAL_MS;
  if (start > now) await wait(start - now, undefined, { signal: init?.signal ?? undefined });
  return fetch(input, init);
};

async function evaluate() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const startedAt = new Date().toISOString();
  const outDir = join("reports", "gemini");
  await mkdir(outDir, { recursive: true });
  const path = join(outDir, startedAt.replaceAll(":", "-") + ".json");
  const missing = ["DATABASE_URL", "GEMINI_API_KEY"].filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    await writeFile(path, JSON.stringify({ fecha: startedAt, estado: "sin ejecutar", variablesFaltantes: missing }, null, 2) + "\n");
    console.error(`Evaluación sin ejecutar. Configurá ${missing.join(" y ")}. Registro: ${path}`);
    return 1;
  }

  const db = getDb();
  const model = new GeminiModel(undefined, fetchForEvaluation);
  const browse = new PostgresCatalogBrowse(db);
  const search = new PostgresCatalogSearch(db, model, "hybrid");
  const results = [];
  for (const scenario of evaluationCases) {
    try {
      const result = await evaluateShoppingCase(scenario, model, {
        search: (filters) => search.search(filters),
        detail: (id) => browse.detail(id),
        exact: (reference) => browse.exact(reference),
        alternatives: (id, filters) => browse.alternatives(id, filters),
      });
      results.push(result);
      console.info(`${scenario.id}: ${result.estado}`);
    } catch (error) {
      const code = error instanceof AiError ? error.code : "ERROR_EVALUACION";
      results.push({ id: scenario.id, consulta: scenario.message, estado: "error", codigo: code });
      console.error(`${scenario.id}: ${code}`);
    }
  }
  const approved = results.filter(({ estado }) => estado === "aprobado").length;
  await writeFile(path, JSON.stringify({
    fecha: startedAt, proveedor: "Gemini", aprobados: approved, total: results.length, casos: results,
  }, null, 2) + "\n");
  console.info(`${approved}/${results.length} casos aprobados. Evidencia: ${path}`);
  return approved === results.length ? 0 : 1;
}

void evaluate()
  .then((code) => { process.exitCode = code; })
  .catch(() => {
    console.error("No se pudo preparar o guardar la evaluación de Gemini.");
    process.exitCode = 1;
  })
  .finally(closeDb);
