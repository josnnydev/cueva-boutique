import { handler } from "../netlify/functions/api";
import { setRuntimeEnv } from "../netlify/lib/env";
import { applySecurityHeaders } from "./security";
import type { PagesContext } from "./types";

type NetlifyEvent = Parameters<typeof handler>[0];

type NetlifyResult = {
  statusCode?: number;
  headers?: Record<string, string>;
  body?: string | null;
};

/**
 * Traduce la Request de Cloudflare Pages al evento que espera la Function
 * existente. Así Netlify y Cloudflare comparten exactamente las mismas rutas,
 * validaciones, seguridad y reglas de Puntos Cueva.
 */
export async function toNetlifyEvent(request: Request): Promise<NetlifyEvent> {
  const url = new URL(request.url);
  const headers: Record<string, string> = {};

  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  // Cloudflare puede omitir Host en las cabeceras; sameOrigin y las
  // estadísticas necesitan el host real de la petición.
  if (!headers.host) headers.host = url.host;
  if (!headers["x-forwarded-host"]) headers["x-forwarded-host"] = url.host;

  // La Function histórica lee la IP del cliente desde esta cabecera.
  const clientIp =
    headers["cf-connecting-ip"] || headers["x-forwarded-for"] || "";
  if (clientIp && !headers["x-nf-client-connection-ip"]) {
    headers["x-nf-client-connection-ip"] = clientIp;
  }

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
  } as NetlifyEvent;
}

function toWebResponse(result: NetlifyResult): Response {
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
  const event = await toNetlifyEvent(context.request);
  const run = handler as unknown as (event: NetlifyEvent) => Promise<NetlifyResult>;
  return toWebResponse(await run(event));
}
