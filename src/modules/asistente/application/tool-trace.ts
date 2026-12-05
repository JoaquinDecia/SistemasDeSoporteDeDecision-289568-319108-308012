import { z } from "zod";
import type { ChatTool } from "@/shared/application/ai-models";

const redactable = z.union([z.number().finite(), z.null(), z.literal("redactado")]);
const brief = z.object({
  count: z.number().int().nonnegative().optional(),
  found: z.boolean().optional(),
  accepted: z.boolean().optional(),
  error: z.boolean().optional(),
});
export const toolTraceSchema = z.object({
  tool: z.string(),
  arguments: z.record(z.string(), redactable),
  result: brief,
  durationMs: z.number().int().nonnegative(),
});
export type ToolTrace = z.infer<typeof toolTraceSchema>;

function safeArguments(tool: string, input: unknown): ToolTrace["arguments"] {
  if (typeof input !== "object" || input === null) return {};
  const allowed = {
    buscar_productos: ["texto", "precioMaximo", "categoria", "marca"],
    ver_detalle_producto: ["productoId"],
    buscar_sustitutos: ["productoId"],
    comparar_productos: ["productoIds"],
    agregar_al_carrito: ["productoId", "cantidad"],
    cambiar_cantidad_carrito: ["productoId", "cantidad"],
    quitar_del_carrito: ["productoId"],
  } as Record<string, string[]>;
  const data = input as Record<string, unknown>;
  const entries = (allowed[tool] ?? []).filter((key) => Object.hasOwn(data, key)).map((key) => {
    const value = data[key];
    if (value === null || (typeof value === "number" && Number.isFinite(value))) return [key, value] as const;
    if (key === "productoIds" && Array.isArray(value)) return [key, value.length] as const;
    return [key, "redactado"] as const;
  });
  return Object.fromEntries(entries);
}

function summarize(value: unknown): ToolTrace["result"] {
  if (Array.isArray(value)) return { count: value.length };
  if (value && typeof value === "object" && "aceptado" in value && typeof value.aceptado === "boolean") {
    return { accepted: value.aceptado };
  }
  return { found: value != null };
}

export function traceTools(tools: Record<string, ChatTool>, record?: (trace: ToolTrace) => void) {
  if (!record) return tools;
  return Object.fromEntries(Object.entries(tools).map(([tool, spec]) => [tool, {
    ...spec,
    async execute(input: unknown) {
      const start = performance.now();
      let result: ToolTrace["result"] = { error: true };
      try {
        const value = await spec.execute(input);
        result = summarize(value);
        return value;
      } finally {
        record({ tool, arguments: safeArguments(tool, input), result, durationMs: Math.round(performance.now() - start) });
      }
    },
  }]));
}
