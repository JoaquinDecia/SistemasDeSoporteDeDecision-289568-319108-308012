import type { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const COOKIE_NAME = "mercanova_session";
const uuid = z.uuid();

export function readSession(request: NextRequest) {
  const id = uuid.safeParse(request.cookies.get(COOKIE_NAME)?.value);
  return id.success ? id.data : undefined;
}

export function withSession(response: NextResponse, request: NextRequest, newSessionId?: string) {
  response.headers.set("Cache-Control", "private, no-store");
  if (newSessionId) {
    response.cookies.set(COOKIE_NAME, newSessionId, {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/",
    });
  }
  return response;
}
