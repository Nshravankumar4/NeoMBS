import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createSessionToken, verifyCredentials, verifySessionToken } from "./auth";

const original = {
  AUTH_USER_ID: process.env.AUTH_USER_ID,
  AUTH_PASSWORD: process.env.AUTH_PASSWORD,
  AUTH_SECRET: process.env.AUTH_SECRET,
};

beforeAll(() => {
  process.env.AUTH_USER_ID = "test-user";
  process.env.AUTH_PASSWORD = "test-password";
  process.env.AUTH_SECRET = "test-only-secret-with-at-least-32-characters";
});

afterAll(() => {
  for (const key of ["AUTH_USER_ID", "AUTH_PASSWORD", "AUTH_SECRET"] as const) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("auth helper", () => {
  it("accepts configured credentials and rejects wrong ones", () => {
    expect(verifyCredentials("test-user", "test-password")).toBe(true);
    expect(verifyCredentials(" test-user ", "test-password")).toBe(true);
    expect(verifyCredentials("TEST-USER", "test-password")).toBe(false);
    expect(verifyCredentials("test-user", "wrong")).toBe(false);
  });

  it("creates and verifies signed session tokens and rejects tampered tokens", () => {
    const token = createSessionToken("test-user");
    expect(verifySessionToken(token)).toEqual({ userId: "test-user" });
    expect(verifySessionToken(`${token}x`)).toBeNull();
    expect(verifySessionToken("invalid")).toBeNull();
    expect(verifySessionToken(undefined)).toBeNull();
  });
});
