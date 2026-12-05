import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { saveShoppingTurn } from "@/modules/asistente/application/shopping-chat";
import { PostgresCatalogBrowse } from "@/modules/catalogo/infrastructure/db/catalog-browse";
import { PostgresConversations } from "@/modules/asistente/infrastructure/db/postgres-conversations";
import { chatResponse } from "./chat-response";
import { PostgresCatalogSearch } from "@/modules/catalogo/infrastructure/db/catalog-search";
import { DELIVERY_MODES, EMPTY_CART } from "@/modules/ventas/application/checkout";
import { PostgresCheckout } from "@/modules/ventas/infrastructure/db/postgres-checkout";
import { DomainError } from "@/shared/domain/domain-error";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { getDb, type Database } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { readSession, withSession } from "./session";
import { apiError, unexpectedResponse } from "./api-error";

const filters = z.strictObject({
  text: z.string().trim().max(160).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  brand: z.string().trim().min(1).max(100).optional(),
  productId: z.string().trim().min(1).max(100).optional(),
  maxPrice: z.coerce.number().positive().max(99_999_999).optional(),
});
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("chat"), message: z.string().trim().min(1).max(1000) }),
  z.strictObject({
    action: z.literal("confirm"),
    cartToken: z.string().regex(/^[a-f0-9]{64}$/),
    deliveryMode: z.enum(DELIVERY_MODES),
  }),
  z.strictObject({ action: z.literal(["add", "setQuantity"]), productId: filters.shape.productId.unwrap(), quantity: z.int().positive() }),
  z.strictObject({ action: z.literal("remove"), productId: filters.shape.productId.unwrap() }),
]);

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = filters.safeParse(Object.fromEntries(params));
  if (!parsed.success || new Set(params.keys()).size !== params.size) {
    return apiError(400, "SOLICITUD_INVALIDA", "Revisá los filtros de búsqueda.");
  }

  try {
    const db = getDb();
    const catalog = new PostgresCatalogBrowse(db);
    if (parsed.data.productId) {
      const detail = await catalog.detail(parsed.data.productId);
      return detail ? withSession(NextResponse.json(detail), request)
        : apiError(404, "PRODUCTO_NO_ENCONTRADO", "No encontramos ese producto.");
    }
    const session = await resolveSession(db, readSession(request));
    const [products, cart, options, history] = await Promise.all([
      catalog.list(parsed.data),
      session.created ? EMPTY_CART : new PostgresCheckout(db).read(session.id),
      catalog.options(),
      session.created ? [] : new PostgresConversations(db).read(session.id),
    ]);
    return withSession(NextResponse.json({ products, cart, options, history }), request, session.created ? session.id : undefined);
  } catch (error) {
    return unexpectedResponse(error, "No se pudo cargar el catálogo. Probá de nuevo.");
  }
}

export async function POST(request: NextRequest) {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return apiError(415, "FORMATO_INVALIDO", "La solicitud debe estar en JSON.");
  }
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(400, "SOLICITUD_INVALIDA", "Revisá los datos de la solicitud.");

  let newSessionId: string | undefined;
  let response: NextResponse;
  try {
    const sessionId = readSession(request);
    if (parsed.data.action === "confirm") {
      if (!sessionId) throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");
      const order = await new PostgresCheckout(getDb()).confirm(sessionId, parsed.data.cartToken, parsed.data.deliveryMode);
      return withSession(NextResponse.json({ order }), request);
    }

    const db = getDb();
    const session = await resolveSession(db, sessionId);
    if (session.created) newSessionId = session.id;
    if (parsed.data.action !== "chat") {
      const cart = await new PostgresCheckout(db).change(session.id, parsed.data);
      return withSession(NextResponse.json({ cart }), request, newSessionId);
    }

    const model = new GeminiModel();
    const browsing = new PostgresCatalogBrowse(db);
    const { message } = parsed.data;
    response = chatResponse({ message, sessionId: session.id, signal: request.signal }, {
      model,
      catalog: {
        search: (filters) => new PostgresCatalogSearch(db, model, "hybrid").search(filters),
        detail: (id) => browsing.detail(id),
        exact: (reference) => browsing.exact(reference),
        alternatives: (id, filters) => browsing.alternatives(id, filters),
      },
      conversations: new PostgresConversations(db),
      readCart: () => new PostgresCheckout(db).read(session.id),
      saveTurn: (turn, traces) => db.transaction((tx) => saveShoppingTurn(
        session.id, message, turn, new PostgresCheckout(tx), new PostgresConversations(tx), traces,
      )),
      saveFailedTools: (traces) => new PostgresConversations(db).recordFailedToolCalls(session.id, traces),
    });
  } catch (error) {
    response = unexpectedResponse(error, "No se pudo completar la operación. Probá de nuevo.");
  }
  return withSession(response, request, newSessionId);
}

async function resolveSession(db: Database, id?: string) {
  const [existing] = id
    ? await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.id, id))
    : [];
  if (existing) return { id: existing.id, created: false };

  const [created] = await db.insert(sessions).values({}).returning({ id: sessions.id });
  return { id: created.id, created: true };
}
