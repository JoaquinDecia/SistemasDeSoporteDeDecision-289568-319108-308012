const defaultError = "No se pudo completar la operación. Probá de nuevo.";

export async function requestResponse(url: string, init?: RequestInit, fallback = defaultError): Promise<Response> {
  const response = await fetch(url, init).catch(() => {
    throw new Error(fallback);
  });
  if (!response.ok) {
    const result: { error?: unknown } | null = await response.json().catch(() => null);
    throw new Error(typeof result?.error === "string" && result.error.trim() ? result.error : fallback);
  }
  return response;
}

export async function requestJson<T>(url: string, init?: RequestInit, fallback = defaultError): Promise<T> {
  const response = await requestResponse(url, init, fallback);
  return response.json().catch(() => {
    throw new Error(fallback);
  });
}
