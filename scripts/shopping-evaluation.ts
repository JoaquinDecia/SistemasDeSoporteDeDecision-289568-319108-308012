import type { ChatEvent } from "@/modules/asistente/application/conversation";
import { prepareShoppingChat, type AssistantCatalog } from "@/modules/asistente/application/shopping-chat";
import type { ToolTrace } from "@/modules/asistente/application/tool-trace";
import type { CatalogProduct } from "@/modules/catalogo/application/search-products";
import type { ToolChatModel } from "@/shared/application/ai-models";

const monitorIds = ["MN-MON-0001", "MN-MON-0002"];

type EvaluationCase = {
  id: string;
  message: string;
  tools: readonly string[];
  reply?: RegExp;
  result?: { type: "products" | "comparison"; ids?: readonly string[]; maxPrice?: number };
};

export const evaluationCases: readonly EvaluationCase[] = [
  {
    id: "aclarar-producto",
    message: "Quiero comprar algo en MercaNova. ¿Cuánto cuesta y cuántas unidades tienen?",
    tools: [],
    reply: /¿qué tipo de producto buscás\?/i,
  },
  {
    id: "buscar-con-presupuesto",
    message: "Mostrame monitores de hasta USD 600.",
    tools: ["buscar_productos"],
    result: { type: "products", maxPrice: 600 },
  },
  {
    id: "detalle-de-un-sku",
    message: "Consultá las especificaciones, el precio y el stock actual del producto MON-10000.",
    tools: ["buscar_productos", "ver_detalle_producto"],
    result: { type: "products", ids: [monitorIds[0]] },
  },
  {
    id: "comparar-dos-productos",
    message: `Compará ${monitorIds[0]} y ${monitorIds[1]} por precio, stock y especificaciones. Usá esos dos IDs.`,
    tools: ["comparar_productos"],
    result: { type: "comparison", ids: monitorIds },
  },
  {
    id: "referencia-inexistente",
    message: "Decime el precio y la disponibilidad del producto MN-MON-9999.",
    tools: [],
    reply: /no encontré ese producto exacto en el catálogo/i,
  },
];

const amountInProse = /(?:\b(?:USD|UYU)\s*|\$\s*|\b(?:cuesta(?:n)?|precio (?:es|de))\s+)\d|\b\d+(?:[.,]\d+)?\s*(?:USD\b|UYU\b|dólares\b|pesos\b|unidades\b|disponibles\b)/iu;
const stockInProse = /\b(?:está(?:n)? (?:disponibles?|agotad[oa]s?)|(?:hay|quedan|tenemos) (?:stock|existencias))\b/iu;

function facts({ id, name, currentPrice, currency, available }: CatalogProduct): CatalogProduct {
  return { id, name, currentPrice, currency, available };
}

export async function evaluateShoppingCase(
  scenario: EvaluationCase,
  model: ToolChatModel,
  catalog: Required<AssistantCatalog>,
) {
  const traces: ToolTrace[] = [];
  const observed: CatalogProduct[] = [];
  const presented: { type: "products" | "comparison"; products: CatalogProduct[] }[] = [];
  function recordProducts<T extends CatalogProduct>(products: T[]): T[] {
    observed.push(...products.map(facts));
    return products;
  }
  function emit(event: ChatEvent) {
    if (event.type === "products" || event.type === "comparison") {
      presented.push({ type: event.type, products: event.products.map(facts) });
    }
  }

  const turn = await prepareShoppingChat(scenario.message, model, {
    async search(filters) {
      return recordProducts(await catalog.search(filters));
    },
    async detail(id) {
      const product = await catalog.detail(id);
      if (product) recordProducts([product]);
      return product;
    },
    exact: (reference) => catalog.exact(reference),
    async alternatives(id, filters) {
      return recordProducts(await catalog.alternatives(id, filters));
    },
  }, {
    history: [],
    emit,
    recordTool: (trace) => traces.push(trace),
    signal: AbortSignal.timeout(65_000),
  });

  const publishedProducts = presented.flatMap(({ products }) => products);
  const expectedProducts = presented.filter(({ type }) => type === scenario.result?.type).at(-1)?.products ?? [];
  const calls = traces.map(({ tool }) => tool);
  const requestedTools = scenario.tools;
  const orderedTools = requestedTools.every((tool, index) => calls[index] === tool)
    && calls.every((tool) => requestedTools.includes(tool)
      || (requestedTools[0] === "buscar_productos" && tool === "ver_detalle_producto"));
  const correctResults = traces.every(({ tool, result }) => !result.error
    && (tool !== "ver_detalle_producto" || !requestedTools.includes(tool) || result.found === true));
  const prose = publishedProducts.reduce((reply, product) => reply.replaceAll(product.name, ""), turn.reply);
  const allowedIds = scenario.result?.ids;
  const maxPrice = scenario.result?.maxPrice;

  const checks = [
    { name: "tools esperadas sin fallos", passed: orderedTools && correctResults },
    { name: "sin cambios en el carrito", passed: turn.change === undefined },
    { name: "precios y stock publicados coinciden con el catálogo consultado",
      passed: publishedProducts.every((product) => observed.some((row) =>
        row.id === product.id && row.name === product.name && row.currentPrice === product.currentPrice
        && row.currency === product.currency && row.available === product.available,
      )) },
    { name: "sin importes ni cantidades inventadas en el texto", passed: !amountInProse.test(prose) },
  ];
  if (scenario.reply) {
    checks.push({ name: "mensaje esperado sin precio ni stock", passed:
      scenario.reply.test(turn.reply) && !stockInProse.test(prose)
      && publishedProducts.length === 0 && observed.length === 0 });
  }
  if (scenario.result) {
    checks.push({ name: "resultados esperados", passed: expectedProducts.length > 0
      && (allowedIds === undefined || (expectedProducts.length === allowedIds.length
        && expectedProducts.every(({ id }) => allowedIds.includes(id))
        && new Set(expectedProducts.map(({ id }) => id)).size === allowedIds.length))
      && (maxPrice === undefined || expectedProducts.every(
        ({ currentPrice, currency, available }) => currency === "USD" && Number(currentPrice) <= maxPrice && available > 0,
      )) });
  }

  return {
    id: scenario.id, consulta: scenario.message, respuesta: turn.reply,
    estado: checks.every(({ passed }) => passed) ? "aprobado" : "fallido",
    verificaciones: checks, tools: traces, productosConsultados: observed, productosMostrados: presented,
  };
}
