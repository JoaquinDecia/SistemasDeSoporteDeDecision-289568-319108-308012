import { z } from "zod";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { AiError } from "@/shared/application/ai-models";

async function verify() {
  let calls = 0;
  const output = await new GeminiModel().structuredChat({
    system: "Ejecutá buscar con consulta monitor una vez. Después devolvé el código exacto que entregue la tool.",
    messages: [{ role: "user", content: "Buscá el código del monitor." }],
    output: z.object({ codigo: z.string() }),
    tools: {
      buscar: {
        description: "Busca el código de un producto.",
        inputSchema: z.object({ consulta: z.string() }),
        async execute() {
          calls += 1;
          return { codigo: "MN-654" };
        },
      },
    },
  });
  if (calls !== 1 || output.codigo !== "MN-654") throw new Error("La tool y la salida no coincidieron.");
  console.info("Gemini ejecutó la tool y el SDK validó la salida estructurada.");
}

void verify().catch((error: unknown) => {
  console.error(error instanceof AiError ? error.message : "Falló la comprobación de Gemini con tools.");
  process.exitCode = 1;
});
