import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PostgresOrderHistory } from "@/modules/ventas/infrastructure/db/postgres-order-history";
import { getDb } from "@/shared/infrastructure/db/client";
import { readSession, withSession } from "../session";

const orderId = z.uuid().nullable();

export async function GET(request: NextRequest) {
  const parsed = orderId.safeParse(request.nextUrl.searchParams.get("id"));
  if (!parsed.success) {
    return withSession(NextResponse.json({ error: "El identificador de la orden no es válido." }, { status: 400 }), request);
  }

  const sessionId = readSession(request);
  try {
    if (parsed.data) {
      const order = sessionId ? await new PostgresOrderHistory(getDb()).detail(sessionId, parsed.data) : null;
      const response = order ? NextResponse.json({ order })
        : NextResponse.json({ error: "No encontramos esa orden." }, { status: 404 });
      return withSession(response, request);
    }
    const orders = sessionId ? await new PostgresOrderHistory(getDb()).list(sessionId) : [];
    return withSession(NextResponse.json({ orders }), request);
  } catch {
    return withSession(NextResponse.json({ error: "No se pudieron cargar las órdenes." }, { status: 500 }), request);
  }
}
