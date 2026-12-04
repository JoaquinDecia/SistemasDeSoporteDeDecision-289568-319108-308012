import { z } from "zod";
import type { CatalogProduct, CatalogSearch } from "@/modules/catalogo/application/search-products";
import type { Checkout } from "@/modules/ventas/application/checkout";
import type { ChatMessage, ToolChatModel } from "@/shared/application/ai-models";
import { HISTORY_WINDOW, type ChatEvent, type Conversations } from "./conversation";

const searchInput = z.object({
  texto: z.string().trim().min(2).max(160).nullable(),
  precioMaximo: z.number().positive().max(99_999_999).nullable(),
  categoria: z.string().trim().min(1).max(100).nullable().optional(),
  marca: z.string().trim().min(1).max(100).nullable().optional(),
});

const addInput = z.object({
  productoId: z.string().trim().min(1).max(100),
  cantidad: z.number().int().positive(),
});

const needSchema = z.object({
  tipoProducto: z.string().trim().min(1).max(160).nullable(),
  uso: z.string().trim().min(1).max(240).nullable(),
  presupuestoMaximo: searchInput.shape.precioMaximo,
  faltantes: z.array(z.enum(["tipoProducto", "uso", "presupuesto"])).max(3),
});

const followUp = {
  tipoProducto: "¿Qué tipo de producto buscás?",
  uso: "¿Para qué lo vas a usar principalmente?",
  presupuesto: "¿Cuál es tu presupuesto máximo en USD?",
} as const;

const toolOutput = z.object({ faltaTipoDeProducto: z.boolean() });

export type ShoppingTurn = { reply: string; addition?: z.infer<typeof addInput> };

export async function prepareShoppingChat(
  message: string,
  model: ToolChatModel,
  catalog: CatalogSearch,
  options?: {
    history: ChatMessage[];
    emit(event: ChatEvent): void;
    signal: AbortSignal;
  },
): Promise<ShoppingTurn> {
  const outcome: {
    products?: CatalogProduct[];
    addition?: z.infer<typeof addInput>;
  } = {};
  const messages: ChatMessage[] = [...(options?.history.slice(-HISTORY_WINDOW) ?? []), { role: "user", content: message }];
  const need = await model.structuredChat({
    system: [
      "Interpretá la necesidad de compra en MercaNova a partir de la conversación.",
      "Si menciona una categoría, un modelo concreto, un ID o una referencia clara del historial, identificá el producto.",
      "Si corresponde a una consulta general sin intención de comprar, no inventes un producto ni datos faltantes.",
      "Indicá en faltantes solo los datos imprescindibles para responder a una consulta de compra, no los opcionales.",
      "Un producto claro no requiere presupuesto ni uso por defecto. Si no se indicó presupuesto máximo en USD, devolvé null.",
    ].join(" "),
    messages,
    tools: {},
    output: needSchema,
    signal: options?.signal,
  });
  options?.signal.throwIfAborted();
  const missing = need.faltantes[0];
  if (missing !== undefined) return { reply: followUp[missing] };
  if (need.tipoProducto === null) return { reply: "Puedo ayudarte a buscar productos en MercaNova. ¿Qué tipo de producto buscás?" };

  await model.structuredChat({
    system: [
      "Sos el asistente de compras de MercaNova.",
      "Si sabés qué producto busca el usuario, usá buscar_productos.",
      "Usá términos cortos del catálogo, que está en inglés. Por ejemplo monitor, laptop o headphones.",
      "Respetá el precio máximo indicado en USD. Si no lo indica, usá null.",
      "Si el usuario exige una categoría o marca, pasá sus nombres del catálogo; si no, omitilos.",
      "Solo si el usuario pide agregar al carrito, llamá agregar_al_carrito una vez con un ID devuelto por la búsqueda.",
      "Si pide un producto sin elegir uno de los resultados, podés tomar el más económico. Usá cantidad 1 si no la indica.",
      "La confirmación de la orden se hace en la interfaz. Nunca confirmes una compra.",
      "Al terminar devolvé únicamente la interpretación estructurada solicitada.",
    ].join(" "),
    messages,
    stream: Boolean(options),
    signal: options?.signal,
    output: toolOutput,
    tools: {
      buscar_productos: {
        description: "Busca productos activos con stock mediante texto y precio máximo en USD.",
        inputSchema: searchInput,
        async execute(input) {
          const { texto, precioMaximo, categoria, marca } = searchInput.parse(input);
          options?.emit({ type: "status", message: "Buscando en el catálogo…" });
          const maxPrice = Math.min(precioMaximo ?? Infinity, need.presupuestoMaximo ?? Infinity);
          outcome.products = await catalog.search({
            text: texto ?? need.tipoProducto ?? undefined,
            maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
            category: categoria ?? undefined, brand: marca ?? undefined,
          });
          options?.emit({ type: "products", products: outcome.products });
          return outcome.products;
        },
      },
      agregar_al_carrito: {
        description: "Solicita agregar al carrito un producto encontrado si el usuario lo pidió.",
        inputSchema: addInput,
        after: "buscar_productos",
        async execute(input) {
          const addition = addInput.parse(input);
          if (!outcome.products?.some(({ id }) => id === addition.productoId)) {
            return { aceptado: false, motivo: "Seleccioná un producto devuelto por la búsqueda." };
          }
          outcome.addition ??= addition;
          return { aceptado: true };
        },
      },
    },
  });

  options?.signal.throwIfAborted();

  let reply = "No pude buscar ese producto. Probá de nuevo con su nombre.";
  if (outcome.addition) {
    reply = "Agregué el producto al carrito. Podés revisar el importe y confirmar la compra.";
  } else if (outcome.products) {
    reply = outcome.products.length > 0
      ? "Estos son los productos que encontré."
      : "No encontré productos disponibles con esos filtros.";
  }
  return { reply, addition: outcome.addition };
}

export async function saveShoppingTurn(
  sessionId: string,
  message: string,
  { reply, addition }: ShoppingTurn,
  checkout: Pick<Checkout, "add" | "read">,
  conversations: Pick<Conversations, "append">,
) {
  const cart = addition
    ? await checkout.add(sessionId, addition.productoId, addition.cantidad)
    : await checkout.read(sessionId);
  await conversations.append(sessionId, message, reply);
  return cart;
}
