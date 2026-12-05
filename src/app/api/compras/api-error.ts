import { NextResponse } from "next/server";
import { AiError } from "@/shared/application/ai-models";
import { DomainError } from "@/shared/domain/domain-error";

export function apiError(status: number, code: string, error: string) {
  return NextResponse.json({ code, error }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function describeError(cause: unknown, fallback: string) {
  if (cause instanceof DomainError) {
    return { status: 409, code: cause.code, message: cause.message };
  }
  if (cause instanceof AiError) {
    return {
      status: cause.code === "IA_CUOTA" ? 429 : 503,
      code: cause.code,
      message: cause.code === "IA_SIN_CLAVE" ? "La asistencia por IA no está configurada." : cause.message,
    };
  }
  return { status: 500, code: "ERROR_INTERNO", message: fallback };
}

export function unexpectedResponse(cause: unknown, fallback: string) {
  const { status, code, message } = describeError(cause, fallback);
  return apiError(status, code, message);
}
