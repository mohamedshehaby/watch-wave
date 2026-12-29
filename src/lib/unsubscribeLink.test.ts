import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unsubscribeSignature, verifyUnsubscribe } from "./unsubscribeLink";

const USER = "cku1p2x3y0000abcd1234efgh";

beforeEach(() => vi.stubEnv("NEXTAUTH_SECRET", "test-secret"));
afterEach(() => vi.unstubAllEnvs());

describe("the unsubscribe link's signature", () => {
  it("is HMAC-SHA256 over the purpose and the user id, keyed by NEXTAUTH_SECRET, as base64url", () => {
    const signature = unsubscribeSignature(USER);
    expect(signature).toBe(createHmac("sha256", "test-secret").update(`new-episode-email-unsubscribe:${USER}`).digest("base64url"));
    expect(signature).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("verifies its own signature and nothing else", () => {
    const signature = unsubscribeSignature(USER)!;
    expect(verifyUnsubscribe(USER, signature)).toBe(true);
    // Another user's id, one changed character, a signature for another purpose or under another key.
    expect(verifyUnsubscribe("cku1p2x3y0000abcd1234efgi", signature)).toBe(false);
    expect(verifyUnsubscribe(USER, `${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`)).toBe(false);
    expect(verifyUnsubscribe(USER, createHmac("sha256", "test-secret").update(`verify-email:${USER}`).digest("base64url"))).toBe(false);
    expect(verifyUnsubscribe(USER, createHmac("sha256", "test-secret").update(USER).digest("base64url"))).toBe(false);
    expect(verifyUnsubscribe(USER, createHmac("sha256", "other-secret").update(`new-episode-email-unsubscribe:${USER}`).digest("base64url"))).toBe(false);
  });

  it.each([
    ["no signature", USER, undefined],
    ["an empty signature", USER, ""],
    ["a short signature", USER, "abc"],
    ["a signature of another length (timingSafeEqual would throw)", USER, "A".repeat(44)],
    ["a repeated parameter", USER, ["a", "b"]],
    ["no user id", undefined, "A".repeat(43)],
    ["a repeated user id", [USER, USER], "A".repeat(43)],
    ["an id that is not an id", "../../etc/passwd", "A".repeat(43)],
    ["an object", { not: "a string" }, "A".repeat(43)],
  ])("refuses %s without throwing", (_name, userId, signature) => {
    expect(verifyUnsubscribe(userId, signature)).toBe(false);
  });

  it.each([[""], [undefined]])("signs and verifies nothing when NEXTAUTH_SECRET is %j (an empty key would let anyone sign)", (secret) => {
    const signature = unsubscribeSignature(USER)!;
    vi.stubEnv("NEXTAUTH_SECRET", secret as string);
    expect(unsubscribeSignature(USER)).toBeNull();
    expect(verifyUnsubscribe(USER, signature)).toBe(false);
    // What an empty key would have produced is refused too.
    expect(verifyUnsubscribe(USER, createHmac("sha256", "").update(`new-episode-email-unsubscribe:${USER}`).digest("base64url"))).toBe(false);
  });
});
