import { handler } from "../backend/api";
import { setRuntimeEnv } from "../backend/lib/env";
import type { ApiEvent, ApiResult } from "../backend/lib/event";
import { applySecurityHeaders } from "./security";
import type { PagesContext } from "./types";

/**
 * Traduce la Request de Cloudflare Pages al evento interno que espera la API.
 * Así las Functions de Pages usan directamente las mismas rutas, validaciones,
 * seguridad y reglas de Puntos Cueva.
 */
export async function toApiEvent(request: Request): Promise<ApiEvent> {
  const url = new URL(request.url);
  const headers: Record<string, string> = {};

  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  // Cloudflare puede omitir Host en las cabeceras; sameOrigin y las
  // estadísticas necesitan el host real de la petición.
  if (!headers.host) headers.host = url.host;
  if (!headers["x-forwarded-host"]) headers["x-forwarded-host"] = url.host;

  const method = request.method.toUpperCase();
  let body: string | null = null;
  if (method !== "GET" && method !== "HEAD") {
    const text = await request.text();
    body = text.length ? text : null;
  }

  return {
    rawUrl: request.url,
    path: url.pathname,
    httpMethod: method,
    headers,
    body,
    isBase64Encoded: false
  };
}

function toWebResponse(result: ApiResult): Response {
  const headers = new Headers();
  for (const [name, value] of Object.entries(result.headers || {})) {
    if (value !== undefined && value !== null) headers.set(name, String(value));
  }
  // `_headers` no se aplica a respuestas de Functions; conservamos HSTS,
  // nosniff, Referrer-Policy, etc. también en la API.
  applySecurityHeaders(headers);

  const status = Number(result.statusCode || 200);
  const empty = status === 204 || status === 205 || status === 304;
  return new Response(empty ? null : result.body ?? "", { status, headers });
}

export async function handleApiRequest(context: PagesContext): Promise<Response> {
  setRuntimeEnv(context.env);
  const event = await toApiEvent(context.request);
  return toWebResponse(await handler(event));
}
