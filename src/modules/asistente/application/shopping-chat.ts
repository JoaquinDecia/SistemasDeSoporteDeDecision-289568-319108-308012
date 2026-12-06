import { z } from "zod";
import type { CatalogBrowse, CatalogDetail } from "@/modules/catalogo/application/browse-catalog";
import type { CatalogProduct, CatalogSearch } from "@/modules/catalogo/application/search-products";
import type { Cart, CartChange, Checkout } from "@/modules/ventas/application/checkout";
import type { ChatMessage, ToolChatModel } from "@/shared/application/ai-models";
import { HISTORY_WINDOW, type ChatEvent, type Conversations, type ProductCard } from "./conversation";

import { traceTools, type ToolTrace } from "./tool-trace";

const searchInput = z.object({
  texto: z.string().trim().min(2).max(160).nullable(),
  precioMaximo: z.number().positive().max(99_999_999).nullable(),
  categoria: z.string().trim().min(1).max(100).nullable().optional(),
  marca: z.string().trim().min(1).max(100).nullable().optional(),
});

const productId = z.string().trim().min(1).max(100);
const detailInput = z.object({ productoId: productId });
const compareInput = z.object({
  productoIds: z.array(productId).min(2).max(4)
    .refine((ids) => new Set(ids).size === ids.length, "Elegí productos distintos."),
});

const addInput = z.object({
  productoId: productId,
  cantidad: z.number().int().positive(),
});

const needSchema = z.object({
  tipoProducto: z.string().trim().min(1).max(160).nullable(),
  uso: z.string().trim().min(1).max(240).nullable(),
  usoEnIngles: z.string().trim().min(1).max(240).nullable().optional(),
  presupuestoMaximo: searchInput.shape.precioMaximo,
  categoria: searchInput.shape.categoria,
  marca: searchInput.shape.marca,
  faltantes: z.array(z.enum(["tipoProducto", "uso", "presupuesto"])).max(3),
  referenciaExacta: z.string().trim().min(1).max(160).nullable().optional(),
  fueraDeAlcance: z.boolean().optional(),
  accionCarrito: z.enum(["ver", "agregar", "cambiar", "quitar"]).nullable().optional(),
});

const followUp = {
  tipoProducto: "¿Qué tipo de producto buscás?",
  uso: "¿Para qué lo vas a usar principalmente?",
  presupuesto: "¿Cuál es tu presupuesto máximo en USD?",
} as const;

const toolOutput = z.object({ faltaTipoDeProducto: z.boolean() });

export type AssistantCatalog = CatalogSearch & Partial<Pick<CatalogBrowse, "detail" | "exact" | "alternatives">>;

function asksToCompare(message: string): boolean {
  return /\b(?:compara(?:r|me|cion)?|compare|diferencias?)\b/i.test(message.normalize("NFD").replace(/\p{M}/gu, ""));
}

function comparisonReferences(message: string, history: ChatMessage[]) {
  const codes = (text: string) => [...new Set(text.toUpperCase().match(/\bMN-[A-Z0-9]+-\d+\b/g))];
  const current = codes(message);
  if (current.length || !/\b(?:(?:es[oa]s|est[oa]s|l[oa]s) dos|amb[oa]s)\b/i.test(message)) return current;
  const previous = history.findLast(({ role }) => role === "user");
  return previous && asksToCompare(previous.content) ? codes(previous.content) : current;
}

function normalizeUse(value?: string | null) {
  return value?.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ");
}

function productCard(
  product: CatalogProduct,
  detail: CatalogDetail | null,
  need: Pick<z.infer<typeof needSchema>, "uso" | "usoEnIngles" | "presupuestoMaximo">,
): ProductCard {
  const requestedUse = normalizeUse(need.uso);
  const translatedUse = need.uso ? normalizeUse(need.usoEnIngles) : undefined;
  const uses = detail?.recommendedFor ?? [];
  const matching = uses.find((value) => {
    const catalogUse = normalizeUse(value);
    return catalogUse !== undefined && (catalogUse === requestedUse || catalogUse === translatedUse);
  });
  const { id, name, currentPrice, currency, available } = product;
  const availability = available > 0 ? "Disponible" : "Agotado";
  let reason = need.presupuestoMaximo !== null && Number(currentPrice) <= need.presupuestoMaximo
    ? availability + " y dentro de tu presupuesto."
    : availability + ".";
  if (matching) reason += " El catálogo lo recomienda para " + matching + ".";
  else if (need.uso) reason += " El catálogo no confirma que sea adecuado para " + need.uso + ".";
  else if (uses[0]) reason += " Uso recomendado en el catálogo: " + uses[0] + ".";
  else if (detail) reason += " Categoría del catálogo: " + detail.category + ".";

  return { id, name, currentPrice, currency, available, reason };
}

function comparisonReply(products: CatalogDetail[], byStock: boolean): string {
  if (products.length < 2) return "No pude encontrar todos los productos. Indicame los IDs que querés comparar.";
  const available = products.filter((product) => product.available > 0);
  if (!available.length) return "Ninguna de las opciones comparadas tiene stock.";
  if (byStock) {
    const maximum = Math.max(...available.map((product) => product.available));
    const highest = available.filter((product) => product.available === maximum);
    return highest.length === 1
      ? highest[0].name + " tiene más stock en esta comparación. Mirá la disponibilidad en la tabla."
      : "Hay un empate en la mayor disponibilidad. Mirá el stock de cada opción en la tabla.";
  }
  if (available.length === 1) return available[0].name + " es la única opción disponible de la comparación.";
  if (available.some((product) => product.currency !== available[0].currency)) {
    return "Las opciones disponibles tienen precios en monedas distintas. Compará las especificaciones de la tabla.";
  }
  const minimum = Math.min(...available.map((product) => Number(product.currentPrice)));
  const cheapest = available.filter((product) => Number(product.currentPrice) === minimum);
  return cheapest.length === 1
    ? cheapest[0].name + " es la opción disponible más económica. Mirá la tabla si priorizás otra característica."
    : "Hay un empate en el menor precio entre las opciones disponibles. Mirá la tabla para elegir por especificaciones.";
}

export type ShoppingTurn = { reply: string; change?: CartChange };

type ShoppingChatOptions = {
  history: ChatMessage[];
  emit(event: ChatEvent): void;
  recordTool?(trace: ToolTrace): void;
  readCart?(): Promise<Cart>;
  signal: AbortSignal;
};

async function prepareCartTurn(
  operation: "ver" | "cambiar" | "quitar",
  messages: ChatMessage[],
  model: ToolChatModel,
  options?: ShoppingChatOptions,
): Promise<ShoppingTurn> {
  if (!options?.readCart) return { reply: "No pude consultar tu carrito. Probá de nuevo." };
  const readCart = options.readCart;

  const outcome: { cart?: Cart; change?: CartChange } = {};
  function stage(change: CartChange) {
    if (!outcome.cart?.items.some(({ productId }) => productId === change.productId)) {
      return { aceptado: false, motivo: "Elegí un producto que esté en el carrito." };
    }
    if (outcome.change) return { aceptado: false, motivo: "Ya hay un cambio previsto para este mensaje." };
    outcome.change = change;
    return { aceptado: true };
  }

  await model.structuredChat({
    system: [
      "Gestioná el carrito del usuario. Llamá primero a ver_carrito para obtener los datos reales.",
      "Si hay una herramienta de edición disponible, usala solo con el ID de un producto del carrito claramente identificado por el usuario.",
      "Si hay varios candidatos o no se indicó la nueva cantidad, no edites el carrito.",
      "Al terminar devolvé únicamente la interpretación estructurada solicitada.",
    ].join(" "),
    messages,
    stream: true,
    signal: options.signal,
    output: toolOutput,
    tools: traceTools({
      ver_carrito: {
        description: "Lee los productos, cantidades, precios y total del carrito actual.",
        inputSchema: z.object({}),
        async execute(input) {
          z.object({}).parse(input);
          const { items, total, currency } = outcome.cart ??= await readCart();
          return { items, total, currency };
        },
      },
      ...(operation === "cambiar" ? { cambiar_cantidad_carrito: {
        description: "Solicita reemplazar la cantidad de un producto del carrito por una cantidad positiva.",
        inputSchema: addInput,
        after: "ver_carrito",
        async execute(input: unknown) {
          const { productoId, cantidad } = addInput.parse(input);
          return stage({ action: "setQuantity", productId: productoId, quantity: cantidad });
        },
      } } : {}),
      ...(operation === "quitar" ? { quitar_del_carrito: {
        description: "Solicita quitar todas las unidades de un producto del carrito.",
        inputSchema: detailInput,
        after: "ver_carrito",
        async execute(input: unknown) {
          return stage({ action: "remove", productId: detailInput.parse(input).productoId });
        },
      } } : {}),
    }, options.recordTool),
  });

  options.signal.throwIfAborted();
  if (outcome.change) {
    return {
      change: outcome.change,
      reply: outcome.change.action === "remove" ? "Quité el producto del carrito." : "Actualicé la cantidad en el carrito.",
    };
  }
  if (!outcome.cart) return { reply: "No pude consultar tu carrito. Probá de nuevo." };
  const { items, total, currency } = outcome.cart;
  if (items.length === 0) return { reply: "Tu carrito está vacío." };
  if (operation !== "ver") {
    return { reply: operation === "cambiar"
      ? "Indicame qué producto del carrito querés cambiar y cuántas unidades querés dejar."
      : "Indicame qué producto del carrito querés quitar." };
  }
  return { reply: "En tu carrito tenés " + items.map(({ quantity, name }) => quantity + " × " + name).join(", ") +
    ". Total: " + currency + " " + total + "." };
}

export async function prepareShoppingChat(
  message: string,
  model: ToolChatModel,
  catalog: AssistantCatalog,
  options?: ShoppingChatOptions,
): Promise<ShoppingTurn> {
  const outcome: {
    products?: ProductCard[];
    comparison?: CatalogDetail[];
    incompleteComparison?: boolean;
    change?: CartChange;
  } = {};
  const history = options?.history.slice(-HISTORY_WINDOW) ?? [];
  const messages: ChatMessage[] = [...history, { role: "user", content: message }];
  const byStock = /\b(?:m[aá]s (?:stock|unidades|disponibilidad)|mayor (?:stock|disponibilidad))\b/i.test(message);
  const compareRequested = asksToCompare(message) || (byStock && /\bcu[aá]l(?:es)?\b/i.test(message));
  const comparisonIds = compareRequested && catalog.detail
    ? compareInput.shape.productoIds.safeParse(comparisonReferences(message, history)).data
    : undefined;
  const need = await model.structuredChat({
    system: [
      "Interpretá la necesidad de compra en MercaNova a partir de la conversación.",
      "Si menciona una categoría, un modelo concreto, un ID o una referencia clara del historial, identificá el producto.",
      "FueraDeAlcance es true si la consulta no trata sobre la tienda, sus productos o una compra; no inventes datos faltantes en ese caso.",
      "ReferenciaExacta es un SKU, ID o nombre completo escrito por el usuario de un único modelo que busca explícitamente; no traduzcas ni inventes el nombre. Para una categoría general o comparación entre varios, devolvé null.",
      "Indicá en faltantes solo los datos imprescindibles para responder a una consulta de compra, no los opcionales.",
      "Un producto claro no requiere presupuesto ni uso por defecto. Si no se indicó presupuesto máximo en USD, devolvé null.",
      "Traducí el uso solicitado a una frase breve en inglés en usoEnIngles, preservando requisitos, restricciones y negaciones. Si no hay un uso, devolvé null.",
      "Si el usuario exige una categoría o marca, indicá sus nombres tal como aparecerían en el catálogo en inglés. Si no las exige, devolvé null.",
      "AccionCarrito es ver, agregar, cambiar o quitar solo si el último mensaje pide explícitamente esa acción sobre el carrito. Una consulta de productos o un pedido de confirmar la compra no es una acción del carrito. En esos casos devolvé null.",
    ].join(" "),
    messages,
    tools: {},
    output: needSchema,
    signal: options?.signal,
  });
  options?.signal.throwIfAborted();
  if (need.fueraDeAlcance && !comparisonIds) {
    return { reply: "Solo puedo ayudarte con productos, disponibilidad y compras en MercaNova." };
  }
  if (!comparisonIds && need.accionCarrito && need.accionCarrito !== "agregar") {
    return prepareCartTurn(need.accionCarrito, messages, model, options);
  }
  const constraints = {
    maxPrice: need.presupuestoMaximo ?? undefined,
    category: need.categoria ?? undefined,
    brand: need.marca ?? undefined,
  };
  const exact = !comparisonIds && need.referenciaExacta && catalog.exact ? await catalog.exact(need.referenciaExacta) : undefined;
  if (exact === null) {
    return { reply: "No encontré ese producto exacto en el catálogo. Revisá el nombre o el código." };
  }
  if (exact?.kind === "ambiguous") {
    const codes = exact.candidates.map(({ sku, id }) => sku === id ? sku : sku + " (" + id + ")");
    return { reply: "Hay varios productos con ese nombre. ¿Cuál buscás? Indicame su SKU o ID: " + codes.join(", ") + "." };
  }
  if (exact && (!exact.active || exact.available <= 0)) {
    const substitutes = traceTools({
      buscar_sustitutos: {
        description: "Busca alternativas relacionadas activas y con stock.",
        inputSchema: detailInput,
        execute: async (input) => (await catalog.alternatives?.(
          detailInput.parse(input).productoId, constraints)) ?? [],
      },
    }, options?.recordTool);
    const result = await substitutes.buscar_sustitutos.execute({ productoId: exact.id }) as CatalogProduct[];
    options?.signal.throwIfAborted();
    if (result.length) options?.emit({ type: "products", products: result.map((product) => ({
      ...product, reason: "Alternativa relacionada en el catálogo.",
    })) });
    const status = exact.active ? exact.name + " está agotado." : "Ese producto no está disponible en la tienda.";
    return { reply: status + (result.length
      ? " Te muestro alternativas del catálogo con stock."
      : " No encontré sustitutos relacionados disponibles con esos filtros.") };
  }
  const missing = comparisonIds ? undefined : need.faltantes[0];
  if (missing !== undefined) return { reply: followUp[missing] };
  if (need.tipoProducto === null && !exact && !comparisonIds) {
    return { reply: "Puedo ayudarte a buscar productos en MercaNova. ¿Qué tipo de producto buscás?" };
  }

  await model.structuredChat({
    system: [
      "Sos el asistente de compras de MercaNova.",
      "Usá buscar_productos para recomendar; si pide datos de un producto identificado, usá ver_detalle_producto con el ID del catálogo.",
      ...(exact ? [`Buscá primero la referencia exacta con los filtros solicitados. Si aparece, usá su ID interno ${exact.id} para consultar el detalle.`] : []),
      "Si pide comparar, usá comparar_productos con 2 a 4 IDs del usuario, historial o catálogo. No inventes IDs.",
      ...(comparisonIds ? [`Compará exactamente estos IDs: ${comparisonIds.join(", ")}.`] : []),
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
    tools: traceTools({
      buscar_productos: {
        description: "Busca productos activos con stock mediante texto y precio máximo en USD.",
        inputSchema: searchInput,
        required: () => !catalog.detail || !compareRequested,
        async execute(input) {
          const { texto, precioMaximo, categoria, marca } = searchInput.parse(input);
          options?.emit({ type: "status", message: "Buscando en el catálogo…" });
          const priceLimit = Math.min(precioMaximo ?? Infinity, constraints.maxPrice ?? Infinity);
          const maxPrice = Number.isFinite(priceLimit) ? priceLimit : undefined;
          const products = await catalog.search({
            ...(exact ? { productId: exact.id } : { text: texto ?? need.tipoProducto ?? undefined }),
            maxPrice,
            category: constraints.category ?? categoria ?? undefined,
            brand: constraints.brand ?? marca ?? undefined,
          });
          outcome.products = await Promise.all(products.map(async (product) =>
            productCard(product, (await catalog.detail?.(product.id)) ?? null, need)));
          options?.emit({ type: "products", products: outcome.products });
          return outcome.products;
        },
      },
      ...(catalog.detail ? { ver_detalle_producto: {
        description: "Consulta especificaciones, precio y disponibilidad actual por ID de un producto activo.",
        inputSchema: detailInput,
        after: exact ? "buscar_productos" : undefined,
        required: () => Boolean(exact && need.accionCarrito !== "agregar"
          && outcome.products?.some(({ id }) => id === exact.id)),
        async execute(input: unknown) {
          const { productoId } = detailInput.parse(input);
          const reference = productoId.toLowerCase();
          const id = exact && (reference === exact.id.toLowerCase() || reference === need.referenciaExacta?.toLowerCase())
            ? exact.id : productoId;
          if (exact && (id !== exact.id || !outcome.products?.some((product) => product.id === id))) return null;
          const detail = (await catalog.detail?.(id)) ?? null;
          if (detail && outcome.products === undefined &&
            (need.presupuestoMaximo === null || Number(detail.currentPrice) <= need.presupuestoMaximo)) {
            outcome.products = [productCard(detail, detail, need)];
            options?.emit({ type: "products", products: outcome.products });
          }
          return detail;
        },
      } } : {}),
      ...(catalog.detail && !exact ? { comparar_productos: {
        description: "Compara 2 a 4 IDs de productos activos con especificaciones, precio y stock actuales.",
        inputSchema: compareInput,
        required: () => comparisonIds !== undefined,
        async execute(input: unknown) {
          const { productoIds } = compareInput.parse(input);
          const ids = comparisonIds ? productoIds.map((id) => id.toUpperCase()) : productoIds;
          if (comparisonIds && (ids.length !== comparisonIds.length || !comparisonIds.every((id) => ids.includes(id)))) {
            return null;
          }
          const products = await Promise.all(ids.map((id) => catalog.detail?.(id)));
          const details = products.filter((product): product is CatalogDetail => product != null);
          outcome.incompleteComparison = details.length !== products.length;
          outcome.comparison = details;
          if (details.length >= 2) options?.emit({ type: "comparison", products: details });
          return details;
        },
      } } : {}),
      ...(!comparisonIds && need.accionCarrito === "agregar" ? { agregar_al_carrito: {
        description: "Solicita agregar al carrito un producto encontrado si el usuario lo pidió.",
        inputSchema: addInput,
        after: "buscar_productos",
        async execute(input: unknown) {
          const { productoId, cantidad } = addInput.parse(input);
          if (!outcome.products?.some(({ id }) => id === productoId)) {
            return { aceptado: false, motivo: "Seleccioná un producto devuelto por la búsqueda." };
          }
          outcome.change ??= { action: "add", productId: productoId, quantity: cantidad };
          return { aceptado: true };
        },
      } } : {}),
    }, options?.recordTool),
  });

  options?.signal.throwIfAborted();

  let reply = "No pude buscar ese producto. Probá de nuevo con su nombre.";
  if (outcome.change) {
    reply = "Agregué el producto al carrito. Podés revisar el importe y confirmar la compra.";
  } else if (outcome.comparison) {
    reply = comparisonReply(outcome.comparison, byStock);
    if (outcome.incompleteComparison && outcome.comparison.length >= 2) reply += " No encontré todos los productos solicitados.";
  } else if (outcome.products) {
    reply = outcome.products.length > 0
      ? "Estos son los productos que encontré: " + outcome.products.map(({ name, id }) => name + " (" + id + ")").join(", ") + "."
      : "No encontré productos disponibles con esos filtros.";
  }
  return { reply, change: outcome.change };
}

export async function saveShoppingTurn(
  sessionId: string,
  message: string,
  { reply, change }: ShoppingTurn,
  checkout: Pick<Checkout, "change" | "read">,
  conversations: Pick<Conversations, "append">,
  traces: ToolTrace[] = [],
) {
  const cart = change
    ? await checkout.change(sessionId, change)
    : await checkout.read(sessionId);
  await conversations.append(sessionId, message, reply, traces);
  return cart;
}
