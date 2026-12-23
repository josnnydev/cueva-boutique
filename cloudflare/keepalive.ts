import { setRuntimeEnv } from "../netlify/lib/env";
import { getSupabase } from "../netlify/lib/supabase";
import { applySecurityHeaders } from "./security";
import type { PagesContext } from "./types";

/**
 * Equivalente HTTP de la Function programada de Netlify: consulta Supabase
 * para que el proyecto gratuito no se pause por inactividad. Cloudflare Pages
 * no programa cron, así que se invoca desde un Worker cron o un ping diario.
 */
export async function handleKeepaliveRequest(
  context: PagesContext
): Promise<Response> {
  setRuntimeEnv(context.env);
  const method = context.request.method.toUpperCase();
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  applySecurityHeaders(headers);

  if (method !== "GET" && method !== "POST" && method !== "HEAD") {
    return new Response(
      JSON.stringify({ ok: false, error: "METHOD_NOT_ALLOWED" }),
      { status: 405, headers }
    );
  }

  try {
    const { error } = await getSupabase()
      .from("categories")
      .select("id")
      .limit(1);

    if (error) throw error;

    return new Response(
      method === "HEAD"
        ? null
        : JSON.stringify({ ok: true, at: new Date().toISOString() }),
      { status: 200, headers }
    );
  } catch (error) {
    console.error("[keepalive]", error);
    return new Response(
      method === "HEAD" ? null : JSON.stringify({ ok: false }),
      { status: 500, headers }
    );
  }
}
