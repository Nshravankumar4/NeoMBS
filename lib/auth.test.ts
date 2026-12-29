import { describe, it, expect } from "vitest";
import { createSessionToken, verifyCredentials, verifySessionToken } from "./auth";

describe("auth helper", () => {
  it("accepts default Admin / Shravan credentials and rejects wrong ones", () => {
    expect(verifyCredentials("Admin", "Shravan")).toBe(true);
    expect(verifyCredentials(" Admin ", "Shravan")).toBe(true);
    expect(verifyCredentials("admin", "Shravan")).toBe(false);
    expect(verifyCredentials("Admin", "wrong")).toBe(false);
  });

  it("creates and verifies signed session tokens and rejects tampered tokens", () => {
    const token = createSessionToken("Admin");
    expect(verifySessionToken(token)).toEqual({ userId: "Admin" });
    expect(verifySessionToken(`${token}x`)).toBeNull();
    expect(verifySessionToken("invalid")).toBeNull();
    expect(verifySessionToken(undefined)).toBeNull();
  });
});

