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
import { AiError } from "@/shared/application/ai-models";
import { DomainError } from "@/shared/domain/domain-error";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { getDb, type Database } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";

const COOKIE_NAME = "mercanova_session";
const uuid = z.uuid();
const filters = z.object({
  text: z.string().trim().max(160).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  brand: z.string().trim().min(1).max(100).optional(),
  productId: z.string().trim().min(1).max(100).optional(),
  maxPrice: z.coerce.number().positive().max(99_999_999).optional(),
});
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("chat"), message: z.string().trim().min(1).max(1000) }),
  z.object({
    action: z.literal("confirm"),
    cartToken: z.string().regex(/^[a-f0-9]{64}$/),
    deliveryMode: z.enum(DELIVERY_MODES),
  }),
  z.object({ action: z.literal(["add", "setQuantity"]), productId: filters.shape.productId.unwrap(), quantity: z.int().positive() }),
  z.object({ action: z.literal("remove"), productId: filters.shape.productId.unwrap() }),
]);

function readSession(request: NextRequest) {
  const id = uuid.safeParse(request.cookies.get(COOKIE_NAME)?.value);
  return id.success ? id.data : undefined;
}

export async function GET(request: NextRequest) {
  const parsed = filters.safeParse({
    text: request.nextUrl.searchParams.get("text") ?? undefined,
    category: request.nextUrl.searchParams.get("category") ?? undefined,
    brand: request.nextUrl.searchParams.get("brand") ?? undefined,
    productId: request.nextUrl.searchParams.get("productId") ?? undefined,
    maxPrice: request.nextUrl.searchParams.get("maxPrice") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Revisá los filtros de búsqueda." }, { status: 400 });

  try {
    const db = getDb();
    const catalog = new PostgresCatalogBrowse(db);
    if (parsed.data.productId) {
      const detail = await catalog.detail(parsed.data.productId);
      return withSession(detail ? NextResponse.json(detail) :
        NextResponse.json({ error: "No encontramos ese producto." }, { status: 404 }), request);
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
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "La solicitud debe estar en JSON." }, { status: 415 });
  }
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisá los datos de la solicitud." }, { status: 400 });

  let newSessionId: string | undefined;
  let response: NextResponse;
  try {
    const db = getDb();
    const sessionId = readSession(request);
    if (parsed.data.action === "confirm") {
      if (!sessionId) throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");
      const order = await new PostgresCheckout(db).confirm(sessionId, parsed.data.cartToken, parsed.data.deliveryMode);
      return withSession(NextResponse.json({ order }), request);
    }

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
        alternatives: (id, maxPrice) => browsing.alternatives(id, maxPrice),
      },
      conversations: new PostgresConversations(db),
      readCart: () => new PostgresCheckout(db).read(session.id),
      saveTurn: (turn, traces) => db.transaction((tx) => saveShoppingTurn(
        session.id, message, turn, new PostgresCheckout(tx), new PostgresConversations(tx), traces,
      )),
      saveFailedTools: (traces) => new PostgresConversations(db).recordFailedToolCalls(session.id, traces),
    });
  } catch (error) {
    response = errorResponse(error);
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

function withSession(response: NextResponse, request: NextRequest, newSessionId?: string) {
  response.headers.set("Cache-Control", "private, no-store");
  if (newSessionId) {
    response.cookies.set(COOKIE_NAME, newSessionId, {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/",
    });
  }
  return response;
}

function errorResponse(error: unknown) {
  if (error instanceof DomainError) return NextResponse.json({ error: error.message }, { status: 409 });
  if (error instanceof AiError) {
    return NextResponse.json({ error: error.message }, { status: error.code === "IA_CUOTA" ? 429 : 503 });
  }
  return NextResponse.json({ error: "No se pudo completar la operación. Probá de nuevo." }, { status: 500 });
}
