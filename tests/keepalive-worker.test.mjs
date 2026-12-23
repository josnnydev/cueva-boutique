import test from "node:test";
import assert from "node:assert/strict";
import worker, { pingKeepalive } from "../keepalive-worker/index.js";

test("keepalive worker hace ping a Pages por defecto", async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const result = await pingKeepalive({}, fakeFetch);

  assert.equal(result.url, "https://cueva-boutique.pages.dev/keepalive");
  assert.equal(result.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://cueva-boutique.pages.dev/keepalive");
  assert.equal(calls[0].options.headers["User-Agent"], "cueva-keepalive/1.0");
});

test("keepalive worker acepta KEEPALIVE_URL personalizada y falla si la respuesta no es 2xx", async () => {
  const seen = [];
  const result = await pingKeepalive(
    { KEEPALIVE_URL: "https://dominio.example/keepalive" },
    async (url) => {
      seen.push(url);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
  );
  assert.equal(seen[0], "https://dominio.example/keepalive");
  assert.equal(result.url, "https://dominio.example/keepalive");

  await assert.rejects(
    pingKeepalive(
      {},
      async () => new Response("error", { status: 503 })
    ),
    /Keepalive respondió 503/
  );
});

test("keepalive worker expone fetch manual y scheduled", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true }), { status: 200 });
  try {
    const response = await worker.fetch(new Request("https://worker.test/"), {});
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.url, "https://cueva-boutique.pages.dev/keepalive");

    let waited = false;
    await worker.scheduled(
      {},
      {},
      { waitUntil: () => { waited = true; } }
    );
    assert.equal(waited, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
