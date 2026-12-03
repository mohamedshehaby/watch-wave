import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  db: { user: { update: vi.fn() } },
  sendEmail: vi.fn(),
  issueToken: vi.fn(),
  consumeToken: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/authTokens", () => ({ issueToken: m.issueToken, consumeToken: m.consumeToken, allowAuthEmail: vi.fn() }));

import { confirmEmailVerification, sendVerificationEmail } from "./authEmails";

beforeEach(() => vi.resetAllMocks());

describe("sendVerificationEmail", () => {
  it("emails a 24h verification link on the configured origin", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example/");
    m.issueToken.mockResolvedValue("tok");
    await sendVerificationEmail("u1", "ada@example.com");
    expect(m.issueToken).toHaveBeenCalledWith("u1", "VERIFY_EMAIL");
    expect(m.sendEmail.mock.calls[0][0]).toMatchObject({ to: "ada@example.com" });
    expect(m.sendEmail.mock.calls[0][0].text).toContain("https://watch.example/auth/verify?token=tok");
    vi.unstubAllEnvs();
  });

  it("never throws, and logs no token or address, when issuing fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.issueToken.mockRejectedValue(Object.assign(new Error("ada@example.com"), { code: "P1001" }));
    await expect(sendVerificationEmail("u1", "ada@example.com")).resolves.toBeUndefined();
    expect(JSON.stringify(err.mock.calls)).not.toContain("ada@example.com");
    err.mockRestore();
  });
});

describe("confirmEmailVerification", () => {
  it("marks the token's user verified", async () => {
    m.consumeToken.mockResolvedValue("u1");
    expect(await confirmEmailVerification("tok")).toBe(true);
    expect(m.consumeToken).toHaveBeenCalledWith("tok", "VERIFY_EMAIL");
    expect(m.db.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { emailVerified: expect.any(Date) } });
  });

  it("is false, and writes nothing, for a bad, used or expired link", async () => {
    m.consumeToken.mockResolvedValue(null);
    expect(await confirmEmailVerification("tok")).toBe(false);
    expect(m.db.user.update).not.toHaveBeenCalled();
  });
});
