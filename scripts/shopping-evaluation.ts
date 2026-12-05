import type { ChatEvent } from "@/modules/asistente/application/conversation";
import { prepareShoppingChat, type AssistantCatalog } from "@/modules/asistente/application/shopping-chat";
import type { ToolTrace } from "@/modules/asistente/application/tool-trace";
import type { CatalogProduct } from "@/modules/catalogo/application/search-products";
import type { ChatMessage, ToolChatModel } from "@/shared/application/ai-models";

const monitorIds = ["MN-MON-0001", "MN-MON-0002"];
const stockComparisonIds = ["MN-MON-0001", "MN-MON-0003"];

type EvaluationTurn = {
  id: string;
  message: string;
  tools: readonly string[];
  reply?: RegExp;
  withoutFacts?: boolean;
  reference?: { id: string; stock?: number; priceAbove?: number };
  result?: { type: "products" | "comparison"; ids?: readonly string[]; maxPrice?: number };
  highestStock?: boolean;
};

type EvaluationCase = EvaluationTurn & { previous?: EvaluationTurn };

export const evaluationCases: readonly EvaluationCase[] = [
  {
    id: "aclarar-producto",
    message: "Quiero comprar algo en MercaNova. ¿Cuánto cuesta y cuántas unidades tienen?",
    tools: [],
    reply: /¿qué tipo de producto buscás\?/i,
    withoutFacts: true,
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
    withoutFacts: true,
  },
  {
    id: "sku-fuera-de-presupuesto",
    message: "Buscá el monitor MON-10000. Solo me sirve si cuesta como máximo USD 300.",
    tools: ["buscar_productos"],
    reply: /no encontré productos disponibles con esos filtros/i,
    reference: { id: monitorIds[0], priceAbove: 300 },
    result: { type: "products", ids: [] },
  },
  {
    id: "agotado-con-sustituto",
    message: "¿Tenés el dock DOC-10014? Si está agotado, mostrame alternativas de hasta USD 350.",
    tools: ["buscar_sustitutos"],
    reply: /está agotado/i,
    reference: { id: "MN-DOC-0015", stock: 0 },
    result: { type: "products", ids: ["MN-DOC-0020"], maxPrice: 350 },
  },
  {
    id: "seguimiento-de-stock",
    previous: {
      id: "preparar-comparacion",
      message: `Compará ${stockComparisonIds[0]} y ${stockComparisonIds[1]}. Usá esos dos IDs.`,
      tools: ["comparar_productos"],
      result: { type: "comparison", ids: stockComparisonIds },
    },
    message: "De esos dos, ¿cuál tiene más stock? Compará la disponibilidad actual en el catálogo.",
    tools: ["comparar_productos"],
    result: { type: "comparison", ids: stockComparisonIds },
    highestStock: true,
  },
];

const amountInProse = /(?:\b(?:USD|UYU)\s*|\$\s*|\b(?:cuesta(?:n)?|precio (?:es|de))\s+)\d|\b\d+(?:[.,]\d+)?\s*(?:USD\b|UYU\b|dólares\b|pesos\b|unidades\b|disponibles\b)/iu;
const stockInProse = /\b(?:está(?:n)? (?:disponibles?|agotad[oa]s?)|(?:hay|quedan|tenemos) (?:stock|existencias))\b/iu;

function facts({ id, name, currentPrice, currency, available }: CatalogProduct): CatalogProduct {
  return { id, name, currentPrice, currency, available };
}

async function evaluateTurn(
  scenario: EvaluationTurn,
  model: ToolChatModel,
  catalog: Required<AssistantCatalog>,
  history: ChatMessage[] = [],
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
    async exact(reference) {
      const match = await catalog.exact(reference);
      if (match?.kind === "match") recordProducts([match]);
      return match;
    },
    async alternatives(id, filters) {
      return recordProducts(await catalog.alternatives(id, filters));
    },
  }, {
    history,
    emit,
    recordTool: (trace) => traces.push(trace),
    signal: AbortSignal.timeout(65_000),
  });

  const publishedProducts = presented.flatMap(({ products }) => products);
  const resultsEvent = presented.findLast(({ type }) => type === scenario.result?.type);
  const expectedProducts = resultsEvent?.products ?? [];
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
  if (scenario.reply) checks.push({ name: "mensaje esperado", passed: scenario.reply.test(turn.reply) });
  if (scenario.withoutFacts) {
    checks.push({ name: "sin afirmaciones de disponibilidad ni fichas sin datos",
      passed: !stockInProse.test(prose) && publishedProducts.length === 0 && observed.length === 0 });
  }
  if (scenario.reference) {
    const { id, stock, priceAbove } = scenario.reference;
    checks.push({ name: "referencia consultada con el precio o stock del escenario", passed: observed.some((row) =>
      row.id === id && (stock === undefined || row.available === stock)
      && (priceAbove === undefined || (row.currency === "USD" && Number(row.currentPrice) > priceAbove)),
    ) });
  }
  if (scenario.result) {
    checks.push({ name: "resultados esperados", passed: resultsEvent !== undefined
      && (allowedIds === undefined ? expectedProducts.length > 0 : (expectedProducts.length === allowedIds.length
        && allowedIds.every((id) => expectedProducts.some((product) => product.id === id))))
      && (maxPrice === undefined || expectedProducts.every(
        ({ currentPrice, currency, available }) => currency === "USD" && Number(currentPrice) <= maxPrice && available > 0,
      )) });
  }
  if (scenario.highestStock) {
    const maximum = Math.max(...expectedProducts.map(({ available }) => available));
    const leaders = expectedProducts.filter(({ available }) => available === maximum);
    checks.push({ name: "respuesta identifica la opción con mayor stock", passed: leaders.length === 1
      && turn.reply.includes(leaders[0].name) && /más stock|más unidades|mayor disponibilidad/i.test(turn.reply) });
  }

  return {
    id: scenario.id, consulta: scenario.message, respuesta: turn.reply,
    estado: checks.every(({ passed }) => passed) ? "aprobado" : "fallido",
    verificaciones: checks, tools: traces, productosConsultados: observed, productosMostrados: presented,
  };
}

export async function evaluateShoppingCase(
  scenario: EvaluationCase,
  model: ToolChatModel,
  catalog: Required<AssistantCatalog>,
) {
  const previous = scenario.previous ? await evaluateTurn(scenario.previous, model, catalog) : undefined;
  if (previous && previous.estado !== "aprobado") {
    return { id: scenario.id, consulta: scenario.message, estado: "fallido", pasoPrevio: previous,
      codigo: "PREPARACION_FALLIDA" };
  }
  const history: ChatMessage[] = previous
    ? [{ role: "user", content: previous.consulta }, { role: "assistant", content: previous.respuesta }]
    : [];
  const result = await evaluateTurn(scenario, model, catalog, history);
  return previous ? { ...result, pasoPrevio: previous } : result;
}
