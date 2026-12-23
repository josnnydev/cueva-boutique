const DEFAULT_KEEPALIVE_URL = "https://cueva-boutique.pages.dev/keepalive";

export async function pingKeepalive(env = {}, fetchImpl = fetch) {
  const url = String(env.KEEPALIVE_URL || DEFAULT_KEEPALIVE_URL).trim();
  const response = await fetchImpl(url, {
    headers: { "User-Agent": "cueva-keepalive/1.0" },
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(`Keepalive respondió ${response.status}`);
  }

  return { url, status: response.status };
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(pingKeepalive(env));
  },

  async fetch(_request, env) {
    try {
      const result = await pingKeepalive(env);
      return Response.json({ ok: true, ...result });
    } catch (error) {
      return Response.json(
        { ok: false, error: error?.message || "No se pudo contactar el keepalive." },
        { status: 502 }
      );
    }
  }
};
