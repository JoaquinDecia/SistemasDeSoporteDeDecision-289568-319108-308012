import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PostgresOrderHistory } from "@/modules/ventas/infrastructure/db/postgres-order-history";
import { getDb } from "@/shared/infrastructure/db/client";
import { apiError, unexpectedResponse } from "../api-error";
import { readSession, withSession } from "../session";

const orderQuery = z.strictObject({ id: z.uuid().optional() });

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = orderQuery.safeParse(Object.fromEntries(params));
  if (!parsed.success || params.size > 1) {
    return apiError(400, "SOLICITUD_INVALIDA", "Revisá el identificador de la orden.");
  }

  const sessionId = readSession(request);
  try {
    if (parsed.data.id) {
      const order = sessionId ? await new PostgresOrderHistory(getDb()).detail(sessionId, parsed.data.id) : null;
      return order ? withSession(NextResponse.json({ order }), request)
        : apiError(404, "ORDEN_NO_ENCONTRADA", "No encontramos esa orden.");
    }
    const orders = sessionId ? await new PostgresOrderHistory(getDb()).list(sessionId) : [];
    return withSession(NextResponse.json({ orders }), request);
  } catch (error) {
    return unexpectedResponse(error, "No se pudieron cargar las órdenes. Probá de nuevo.");
  }
}
