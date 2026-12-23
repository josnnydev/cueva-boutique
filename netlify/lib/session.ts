import type { HandlerEvent } from "@netlify/functions";
import { env } from "./env";
import { getHeader } from "./http";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decodeUtf8,
  encodeUtf8,
  hmacSha256
} from "./crypto";

export const COOKIE_NAME = "cb_session";
export const SESSION_SECONDS = 8 * 60 * 60;

export type SessionPayload = {
  sub: string;
  email: string;
  sv: number;
  iat: number;
  exp: number;
};

async function signature(body: string): Promise<string> {
  return bytesToBase64Url(await hmacSha256(env.SESSION_SECRET, body));
}

export async function signSession(
  payload: Omit<SessionPayload, "iat" | "exp">
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const full: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + SESSION_SECONDS
  };
  const body = bytesToBase64Url(encodeUtf8(JSON.stringify(full)));
  return `${body}.${await signature(body)}`;
}

export async function verifySession(
  token: string | undefined
): Promise<SessionPayload | null> {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [body, provided] = parts;
  if (!body || !provided) return null;
  const expected = await signature(body);
  const a = encodeUtf8(provided);
  const b = encodeUtf8(expected);
  if (a.length !== b.length) return null;

  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a[index] ^ b[index];
  }
  if (diff !== 0) return null;

  try {
    const payload = JSON.parse(
      decodeUtf8(base64UrlToBytes(body))
    ) as SessionPayload;
    if (!payload.sub || !payload.exp) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function readCookie(event: HandlerEvent, name: string): string | undefined {
  const header = getHeader(event, "cookie");
  if (!header) return undefined;

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (key === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return undefined;
}

export function sessionCookie(token: string): string {
  const secure = env.isProduction ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = env.isProduction ? "; Secure" : "";
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
