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

const interpretation = z.object({
  faltaTipoDeProducto: z.boolean(),
});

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
  const result = await model.structuredChat({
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
    messages: [...(options?.history.slice(-HISTORY_WINDOW) ?? []), { role: "user", content: message }],
    stream: Boolean(options),
    signal: options?.signal,
    output: interpretation,
    tools: {
      buscar_productos: {
        description: "Busca productos activos con stock mediante texto y precio máximo en USD.",
        inputSchema: searchInput,
        async execute(input) {
          const { texto, precioMaximo, categoria, marca } = searchInput.parse(input);
          options?.emit({ type: "status", message: "Buscando en el catálogo…" });
          outcome.products = await catalog.search({
            text: texto ?? undefined, maxPrice: precioMaximo ?? undefined,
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

  let reply = "Decime qué tipo de producto buscás.";
  if (outcome.addition) {
    reply = "Agregué el producto al carrito. Podés revisar el importe y confirmar la compra.";
  } else if (outcome.products) {
    reply = outcome.products.length > 0
      ? "Estos son los productos que encontré."
      : "No encontré productos disponibles con esos filtros.";
  } else if (!result.faltaTipoDeProducto) {
    reply = "Indicá un producto y, si querés, un presupuesto máximo.";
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
