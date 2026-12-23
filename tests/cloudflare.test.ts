import test from "node:test";
import assert from "node:assert/strict";
import { handleApiRequest, toNetlifyEvent } from "../cloudflare/api";
import { handleAdminRequest } from "../cloudflare/admin";
import { setRuntimeEnv } from "../netlify/lib/env";

const SECRET = "test-session-secret-0123456789abcdef0123456789abcdef";

const pagesEnv = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_test",
  SESSION_SECRET: SECRET,
  ALLOWED_ORIGIN: "https://cueva.pages.dev",
  CF_PAGES: "1"
};

function request(path: string, init?: RequestInit): Request {
  return new Request(`https://cueva.pages.dev${path}`, init);
}

test("GET /api/health responde con el sobre JSON y cabeceras de la API", async () => {
  const response = await handleApiRequest({
    request: request("/api/health"),
    env: pagesEnv
  });

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.data.configured, true);
  assert.deepEqual(payload.data.missing, []);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.match(
    response.headers.get("content-security-policy") || "",
    /frame-ancestors 'none'/
  );
  assert.match(
    response.headers.get("content-security-policy") || "",
    /frame-src [^;]*https:\/\/www\.google\.com/
  );
  assert.match(response.headers.get("strict-transport-security") || "", /max-age=31536000/);
});

test("las variables faltantes se informan sin usar process.env", async () => {
  const response = await handleApiRequest({
    request: request("/api/health"),
    env: { CF_PAGES: "1" }
  });

  const payload = await response.json();
  assert.equal(payload.data.configured, false);
  assert.deepEqual(payload.data.missing, [
    "SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "SESSION_SECRET"
  ]);
});

test("OPTIONS devuelve CORS para el origen permitido", async () => {
  const response = await handleApiRequest({
    request: request("/api/puntos/pedido", {
      method: "OPTIONS",
      headers: { Origin: "https://cueva.pages.dev" }
    }),
    env: pagesEnv
  });

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://cueva.pages.dev"
  );
  assert.equal(
    response.headers.get("access-control-allow-headers"),
    "Content-Type, X-CB-Request"
  );
  assert.equal(response.headers.get("access-control-max-age"), "86400");
  assert.equal(await response.text(), "");
});

test("OPTIONS acepta el mismo host aunque ALLOWED_ORIGIN apunte a otro dominio", async () => {
  const response = await handleApiRequest({
    request: request("/api/puntos/pedido", {
      method: "OPTIONS",
      headers: { Origin: "https://cueva.pages.dev" }
    }),
    env: { ...pagesEnv, ALLOWED_ORIGIN: "https://anterior.example" }
  });

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://cueva.pages.dev"
  );
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
});

test("las mutaciones exigen same-origin y X-CB-Request: 1", async () => {
  const body = JSON.stringify({
    nombre: "Ana",
    telefono: "8091234567",
    items: [{ id: "product-kz-zs10-pro-x", quantity: 1 }]
  });

  const missingHeader = await handleApiRequest({
    request: request("/api/puntos/pedido", {
      method: "POST",
      headers: {
        Origin: "https://cueva.pages.dev",
        "Content-Type": "application/json"
      },
      body
    }),
    env: pagesEnv
  });
  assert.equal(missingHeader.status, 403);
  assert.equal((await missingHeader.json()).error.code, "CSRF_CHECK");

  const badOrigin = await handleApiRequest({
    request: request("/api/puntos/pedido", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Content-Type": "application/json",
        "X-CB-Request": "1"
      },
      body
    }),
    env: pagesEnv
  });
  assert.equal(badOrigin.status, 403);
  assert.equal((await badOrigin.json()).error.code, "ORIGIN_NOT_ALLOWED");
});

test("las rutas desconocidas de /api devuelven 404", async () => {
  const response = await handleApiRequest({
    request: request("/api/no-existe"),
    env: pagesEnv
  });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error.code, "NOT_FOUND");
});

test("el adaptador traduce cabeceras, IP y cuerpo al evento Netlify", async () => {
  const event = await toNetlifyEvent(
    new Request("https://cueva.pages.dev/api/puntos/pedido?x=1", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.10",
        Origin: "https://cueva.pages.dev"
      },
      body: JSON.stringify({ hola: "mundo" })
    })
  );

  assert.equal(event.httpMethod, "POST");
  assert.equal(event.rawUrl, "https://cueva.pages.dev/api/puntos/pedido?x=1");
  assert.equal(event.headers.host, "cueva.pages.dev");
  assert.equal(event.headers["x-forwarded-host"], "cueva.pages.dev");
  assert.equal(event.headers["x-nf-client-connection-ip"], "203.0.113.10");
  assert.equal(event.isBase64Encoded, false);
  assert.deepEqual(JSON.parse(event.body || "{}"), { hola: "mundo" });
});

test("el panel enruta assets reales y rutas profundas al index", async () => {
  setRuntimeEnv(pagesEnv);
  const requested: string[] = [];
  const env = {
    ...pagesEnv,
    ASSETS: {
      async fetch(input: Request | string | URL): Promise<Response> {
        const url =
          typeof input === "string"
            ? input
            : input instanceof Request
              ? input.url
              : input.href;
        requested.push(url);
        return new Response(`asset:${new URL(url).pathname}`, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      }
    }
  };

  const deep = await handleAdminRequest({
    request: request("/admin/productos/abc"),
    env
  });
  assert.equal(deep.status, 200);
  assert.equal(await deep.text(), "asset:/admin/");
  assert.match(requested[0], /\/admin\/$/);
  assert.equal(deep.headers.get("cache-control"), "no-store");
  assert.equal(deep.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(deep.headers.get("x-frame-options"), "DENY");
  assert.match(
    deep.headers.get("content-security-policy") || "",
    /frame-ancestors 'none'/
  );

  const asset = await handleAdminRequest({
    request: request("/admin/assets/index-123.js"),
    env
  });
  assert.equal(await asset.text(), "asset:/admin/assets/index-123.js");
  assert.match(requested[1], /\/admin\/assets\/index-123\.js$/);
  assert.equal(
    asset.headers.get("cache-control"),
    "public, max-age=31536000, immutable"
  );
  assert.equal(asset.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(asset.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
});
