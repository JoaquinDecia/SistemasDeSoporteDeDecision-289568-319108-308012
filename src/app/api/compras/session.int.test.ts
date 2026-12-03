import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/shared/infrastructure/db/client";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";
import { GET } from "./route";

const cookieName = "mercanova_session";
const createdIds: string[] = [];

async function visit(sessionId?: string) {
  const request = new NextRequest("https://localhost/api/compras", {
    headers: sessionId ? { cookie: cookieName + "=" + sessionId } : undefined,
  });
  const response = await GET(request);
  const cookieId = response.cookies.get(cookieName)?.value;
  if (cookieId) createdIds.push(cookieId);
  return { response, cookieId };
}

afterEach(async () => {
  if (createdIds.length) {
    await getDb().delete(sessions).where(inArray(sessions.id, createdIds));
    createdIds.length = 0;
  }
});

afterAll(closeDb);

describe("sesión anónima de la tienda", () => {
  it("entrega una cookie privada y persiste la sesión en la primera visita", async () => {
    const { response, cookieId } = await visit();

    expect(response.status).toBe(200);
    expect(cookieId).toBeTruthy();
    expect(response.cookies.get(cookieName)).toMatchObject({ httpOnly: true, sameSite: "strict", secure: true, path: "/" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    const records = await getDb().select().from(sessions).where(eq(sessions.id, cookieId!));
    expect(records).toHaveLength(1);
  });

  it("reutiliza la sesión después de recargar y volver a conectar a Postgres", async () => {
    const { cookieId } = await visit();
    expect(cookieId).toBeTruthy();
    await closeDb();

    const { response, cookieId: replacement } = await visit(cookieId);

    expect(response.status).toBe(200);
    expect(replacement).toBeUndefined();
  });

  it.each(["no-es-un-uuid", randomUUID()])("reemplaza una cookie sin sesión válida (%s)", async (id) => {
    const { response, cookieId } = await visit(id);

    expect(response.status).toBe(200);
    expect(cookieId).toBeTruthy();
    expect(cookieId).not.toBe(id);
  });
});
