import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runShoppingChat } from "@/modules/asistente/application/shopping-chat";
import { PostgresCatalogSearch } from "@/modules/catalogo/infrastructure/db/catalog-search";
import { EMPTY_CART } from "@/modules/ventas/application/checkout";
import { PostgresCheckout } from "@/modules/ventas/infrastructure/db/postgres-checkout";
import { AiError } from "@/shared/application/ai-models";
import { DomainError } from "@/shared/domain/domain-error";
import { GeminiModel } from "@/shared/infrastructure/ai/gemini";
import { getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";

const COOKIE_NAME = "mercanova_session";
const uuid = z.uuid();
const filters = z.object({
  text: z.string().trim().max(160).optional(),
  maxPrice: z.coerce.number().positive().max(99_999_999).optional(),
});
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("chat"), message: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal("confirm"), cartToken: z.string().regex(/^[a-f0-9]{64}$/) }),
]);

function readSession(request: NextRequest) {
  const id = uuid.safeParse(request.cookies.get(COOKIE_NAME)?.value);
  return id.success ? id.data : undefined;
}

export async function GET(request: NextRequest) {
  const parsed = filters.safeParse({
    text: request.nextUrl.searchParams.get("text") ?? undefined,
    maxPrice: request.nextUrl.searchParams.get("maxPrice") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Revisá los filtros de búsqueda." }, { status: 400 });

  try {
    const db = getDb();
    const sessionId = readSession(request);
    const [products, cart] = await Promise.all([
      new PostgresCatalogSearch(db).search(parsed.data),
      sessionId ? new PostgresCheckout(db).read(sessionId) : EMPTY_CART,
    ]);
    return NextResponse.json({ products, cart });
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
    const checkout = new PostgresCheckout(db);
    let sessionId = readSession(request);
    if (parsed.data.action === "confirm") {
      if (!sessionId) throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");
      const order = await checkout.confirm(sessionId, parsed.data.cartToken);
      return NextResponse.json({ order });
    }

    const [existing] = sessionId
      ? await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.id, sessionId))
      : [];
    if (!existing) {
      const [created] = await db.insert(sessions).values({}).returning({ id: sessions.id });
      newSessionId = created.id;
      sessionId = created.id;
    } else {
      sessionId = existing.id;
    }
    const result = await runShoppingChat(parsed.data.message, sessionId, new GeminiModel(), new PostgresCatalogSearch(db), checkout);
    response = NextResponse.json(result);
  } catch (error) {
    response = errorResponse(error);
  }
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
