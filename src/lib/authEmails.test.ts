import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  db: { user: { update: vi.fn(), findMany: vi.fn() } },
  sendEmail: vi.fn(),
  issueToken: vi.fn(),
  consumeToken: vi.fn(),
  allowAuthEmail: vi.fn(),
  findUserByEmail: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/auth/findUserByEmail", () => ({ findUserByEmail: m.findUserByEmail }));
vi.mock("@/lib/authTokens", () => ({ issueToken: m.issueToken, consumeToken: m.consumeToken, allowAuthEmail: m.allowAuthEmail }));

import { confirmEmailVerification, processPasswordResetRequest, sendVerificationEmail } from "./authEmails";

beforeEach(() => {
  vi.resetAllMocks();
  m.allowAuthEmail.mockResolvedValue(true);
});

describe("sendVerificationEmail", () => {
  it("emails a 24h verification link on the configured origin", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example/");
    m.issueToken.mockResolvedValue("tok");
    await sendVerificationEmail("u1", "ada@example.com", "203.0.113.9");
    expect(m.allowAuthEmail).toHaveBeenCalledWith({ email: "ada@example.com", ip: "203.0.113.9" });
    expect(m.issueToken).toHaveBeenCalledWith("u1", "VERIFY_EMAIL");
    expect(m.sendEmail.mock.calls[0][0]).toMatchObject({ to: "ada@example.com" });
    expect(m.sendEmail.mock.calls[0][0].text).toContain("https://watch.example/auth/verify?token=tok");
    vi.unstubAllEnvs();
  });

  it("links to the Arabic page for an Arabic visitor", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example/");
    m.issueToken.mockResolvedValue("tok");
    await sendVerificationEmail("u1", "ada@example.com", null, "ar");
    expect(m.sendEmail.mock.calls[0][0].text).toContain("https://watch.example/ar/auth/verify?token=tok");
    vi.unstubAllEnvs();
  });

  it("is throttled: sends nothing, and issues no token, once the email or IP is over its limit", async () => {
    m.allowAuthEmail.mockResolvedValue(false);
    await sendVerificationEmail("u1", "ada@example.com", "203.0.113.9");
    expect(m.issueToken).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("never throws, and logs no token or address, when issuing fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.issueToken.mockRejectedValue(Object.assign(new Error("ada@example.com"), { code: "P1001" }));
    await expect(sendVerificationEmail("u1", "ada@example.com", null)).resolves.toBeUndefined();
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

describe("processPasswordResetRequest", () => {
  it("resolves the account with the same resolver sign-in uses", async () => {
    m.issueToken.mockResolvedValue("tok");
    m.findUserByEmail.mockResolvedValue({ id: "upper", email: "Bob@x.com", hashedPassword: "h" });
    await processPasswordResetRequest("bob@x.com", null);
    expect(m.findUserByEmail).toHaveBeenCalledWith("bob@x.com");
    expect(m.issueToken).toHaveBeenCalledWith("upper", "RESET_PASSWORD");
    expect(m.sendEmail.mock.calls[0][0].to).toBe("Bob@x.com");
  });
});
