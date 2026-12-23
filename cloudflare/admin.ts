import { setRuntimeEnv } from "../netlify/lib/env";
import { applySecurityHeaders } from "./security";
import type { PagesContext } from "./types";

function withAdminHeaders(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");

  // Los assets de Vite llevan hash: caché inmutable. El shell de la SPA y los
  // errores nunca se cachean. Se replica `_headers` porque las respuestas de
  // Pages Functions no lo reciben automáticamente.
  const isHashedAsset = pathname.startsWith("/admin/assets/");
  headers.set(
    "Cache-Control",
    isHashedAsset && response.ok
      ? "public, max-age=31536000, immutable"
      : "no-store"
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

/**
 * Respaldo SPA del panel.
 *
 * En Netlify `[[redirects]] from = "/admin/*"` reescribe las rutas profundas,
 * pero en Cloudflare Pages un `_redirects` con `/admin/*` también interceptaría
 * `/admin/assets/*` (los redirects se aplican antes que los estáticos). Por eso
 * el fallback se resuelve aquí: los assets reales se sirven desde ASSETS y
 * cualquier otra ruta de /admin recibe el index del panel con sus cabeceras.
 */
export async function handleAdminRequest(context: PagesContext): Promise<Response> {
  setRuntimeEnv(context.env);

  const assets = context.env?.ASSETS;
  if (!assets || typeof assets.fetch !== "function") {
    return withAdminHeaders(new Response("Not found", { status: 404 }), "/admin/");
  }

  const url = new URL(context.request.url);
  const method = context.request.method.toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    return withAdminHeaders(await assets.fetch(context.request), url.pathname);
  }

  if (url.pathname.startsWith("/admin/assets/")) {
    return withAdminHeaders(await assets.fetch(context.request), url.pathname);
  }

  const shellUrl = new URL("/admin/", url);
  const shell = await assets.fetch(
    new Request(shellUrl.href, {
      method,
      headers: context.request.headers
    })
  );
  return withAdminHeaders(shell, url.pathname);
}
