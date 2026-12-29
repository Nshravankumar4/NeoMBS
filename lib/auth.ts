import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "neombs_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getCredentials(): { userId: string; password: string } | null {
  const userId = process.env.AUTH_USER_ID?.trim();
  const password = process.env.AUTH_PASSWORD;
  return userId && password ? { userId, password } : null;
}

export function isAuthConfigured(): boolean {
  return Boolean(getCredentials() && process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32);
}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET must be configured with at least 32 characters.");
  return secret;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyCredentials(userId: string, password: string): boolean {
  const expected = getCredentials();
  return Boolean(expected && isAuthConfigured() && safeEqual(userId.trim(), expected.userId) && safeEqual(password, expected.password));
}

export function createSessionToken(userId: string): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ userId, expiresAt })).toString("base64url");
  const sig = createHmac("sha256", getSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): { userId: string } | null {
  if (!token || !isAuthConfigured()) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;

  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = createHmac("sha256", getSecret()).update(payload).digest("base64url");
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      userId?: string;
      expiresAt?: number;
    };
    if (!parsed.userId || !parsed.expiresAt || Date.now() > parsed.expiresAt) return null;
    const credentials = getCredentials();
    if (!credentials || !safeEqual(parsed.userId, credentials.userId)) return null;
    return { userId: parsed.userId };
  } catch {
    return null;
  }
}

export function getAuthenticatedUser(req: NextRequest): { userId: string } | null {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  return verifySessionToken(token);
}

