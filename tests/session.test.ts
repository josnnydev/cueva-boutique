import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { signSession, verifySession } from "../backend/lib/session";
import { hashValue } from "../backend/lib/auth";
import { setRuntimeEnv } from "../backend/lib/env";

const SECRET = "test-session-secret-0123456789abcdef0123456789abcdef";

test("hashValue produce el mismo HMAC-SHA256 que Node", async () => {
  setRuntimeEnv({ SESSION_SECRET: SECRET });
  const expected = crypto.createHmac("sha256", SECRET).update("hola").digest("hex");
  assert.equal(await hashValue("hola"), expected);
});

test("las sesiones de Web Crypto son compatibles con las de Node", async () => {
  setRuntimeEnv({ SESSION_SECRET: SECRET, CONTEXT: "production" });

  const token = await signSession({
    sub: "user-1",
    email: "admin@example.com",
    sv: 3
  });
  const [body, signature] = token.split(".");
  const expected = crypto
    .createHmac("sha256", SECRET)
    .update(body)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  assert.equal(signature, expected);

  const payload = await verifySession(token);
  assert.equal(payload?.sub, "user-1");
  assert.equal(payload?.sv, 3);

  assert.equal(await verifySession(`${token}x`), null);
  const tamperedSignature =
    signature.slice(0, -1) + (signature.endsWith("A") ? "B" : "A");
  assert.equal(await verifySession(`${body}.${tamperedSignature}`), null);

  // Token creado con la implementación anterior (node:crypto) sigue valiendo.
  const now = Math.floor(Date.now() / 1000);
  const legacyBody = Buffer.from(
    JSON.stringify({
      sub: "user-2",
      email: "legacy@example.com",
      sv: 1,
      iat: now,
      exp: now + 3600
    })
  ).toString("base64url");
  const legacySignature = crypto
    .createHmac("sha256", SECRET)
    .update(legacyBody)
    .digest("base64url");
  const legacyPayload = await verifySession(`${legacyBody}.${legacySignature}`);
  assert.equal(legacyPayload?.sub, "user-2");
});

test("verifySession rechaza tokens expirados", async () => {
  setRuntimeEnv({ SESSION_SECRET: SECRET });
  const now = Math.floor(Date.now() / 1000) - 7200;
  const body = Buffer.from(
    JSON.stringify({
      sub: "user-3",
      email: "old@example.com",
      sv: 1,
      iat: now,
      exp: now + 3600
    })
  ).toString("base64url");
  const signature = crypto
    .createHmac("sha256", SECRET)
    .update(body)
    .digest("base64url");
  assert.equal(await verifySession(`${body}.${signature}`), null);
});
