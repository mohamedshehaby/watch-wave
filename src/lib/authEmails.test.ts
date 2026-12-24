import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  db: { user: { update: vi.fn(), findMany: vi.fn() } },
  sendEmail: vi.fn(),
  issueToken: vi.fn(),
  consumeToken: vi.fn(),
  allowAuthEmail: vi.fn(),
  allowPasswordNotice: vi.fn(),
  findUserByEmail: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/auth/findUserByEmail", () => ({ findUserByEmail: m.findUserByEmail }));
vi.mock("@/lib/authTokens", () => ({ issueToken: m.issueToken, consumeToken: m.consumeToken, allowAuthEmail: m.allowAuthEmail, allowPasswordNotice: m.allowPasswordNotice }));

import { confirmEmailVerification, processPasswordResetRequest, sendPasswordChangedNotice, sendVerificationEmail } from "./authEmails";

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
    // English is byte-identical to the email sent before translation.
    expect(m.sendEmail.mock.calls[0][0]).toEqual({
      to: "ada@example.com",
      subject: "Verify your Watch Wave email",
      text: "Open this link within 24 hours to verify your email address:\n\nhttps://watch.example/auth/verify?token=tok",
    });
    vi.unstubAllEnvs();
  });

  it("links to the Arabic page for an Arabic visitor", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example/");
    m.issueToken.mockResolvedValue("tok");
    await sendVerificationEmail("u1", "ada@example.com", null, "ar");
    expect(m.sendEmail.mock.calls[0][0]).toEqual({
      to: "ada@example.com",
      subject: "تأكيد بريدك الإلكتروني على Watch Wave",
      text: "افتح هذا الرابط خلال 24 ساعة لتأكيد عنوان بريدك الإلكتروني:\n\nhttps://watch.example/ar/auth/verify?token=tok",
    });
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

  it("sends the same English reset email as before translation", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
    m.issueToken.mockResolvedValue("tok");
    m.findUserByEmail.mockResolvedValue({ id: "u1", email: "ada@example.com", hashedPassword: "h" });
    await processPasswordResetRequest("ada@example.com", null);
    expect(m.sendEmail.mock.calls[0][0]).toEqual({
      to: "ada@example.com",
      subject: "Reset your Watch Wave password",
      text:
        "Open this link within 1 hour to choose a new password:\n\nhttps://watch.example/auth/reset?token=tok\n\n" +
        "If you didn't ask for this, you can ignore this email; your password stays the same.",
    });
    vi.unstubAllEnvs();
  });

  it("tells an OAuth-only account how it signs in, in English and in Arabic, with no token", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
    m.findUserByEmail.mockResolvedValue({ id: "u1", email: "ada@example.com", hashedPassword: null });
    await processPasswordResetRequest("ada@example.com", null);
    await processPasswordResetRequest("ada@example.com", null, "ar");
    expect(m.issueToken).not.toHaveBeenCalled();
    expect(m.sendEmail.mock.calls[0][0]).toEqual({
      to: "ada@example.com",
      subject: "Your Watch Wave sign-in",
      text:
        "Someone asked to reset the password for this Watch Wave account. " +
        "This account signs in with Google and has no password, so there is nothing to reset. " +
        "Sign in with that provider instead: https://watch.example/auth\n\nIf this wasn't you, you can ignore this email.",
    });
    const arabic = m.sendEmail.mock.calls[1][0];
    expect(arabic.subject).toBe("تسجيل الدخول إلى Watch Wave");
    expect(arabic.text).toContain("عبر Google");
    expect(arabic.text).toContain("\n\nhttps://watch.example/ar/auth\n\n");
    vi.unstubAllEnvs();
  });
});

describe("sendPasswordChangedNotice", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example/");
    m.allowPasswordNotice.mockResolvedValue(true);
  });

  it("tells the owner, with the way back in, under its own throttle", async () => {
    await sendPasswordChangedNotice("ada@example.com");
    expect(m.allowPasswordNotice).toHaveBeenCalledWith("ada@example.com");
    expect(m.allowAuthEmail).not.toHaveBeenCalled();
    expect(m.sendEmail.mock.calls[0][0]).toEqual({
      to: "ada@example.com",
      subject: "Your Watch Wave password was changed",
      text: "The password for your Watch Wave account was just set or changed.\n\nIf this was you, there is nothing to do. If it wasn't, choose a new password now:\n\nhttps://watch.example/auth/forgot",
    });
    vi.unstubAllEnvs();
  });

  it("writes in Arabic and links to the Arabic page for an Arabic visitor", async () => {
    await sendPasswordChangedNotice("ada@example.com", "ar");
    const sent = m.sendEmail.mock.calls[0][0];
    expect(sent.subject).toBe("تغيّرت كلمة مرورك على Watch Wave");
    expect(sent.text.endsWith("https://watch.example/ar/auth/forgot")).toBe(true);
    vi.unstubAllEnvs();
  });

  it("sends nothing when throttled or when the account has no address", async () => {
    m.allowPasswordNotice.mockResolvedValue(false);
    await sendPasswordChangedNotice("ada@example.com");
    await sendPasswordChangedNotice(null);
    expect(m.sendEmail).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("never throws: a failure is logged by name and code only", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.allowPasswordNotice.mockRejectedValue(new Error("db down: ada@example.com"));
    await expect(sendPasswordChangedNotice("ada@example.com")).resolves.toBeUndefined();
    expect(JSON.stringify(err.mock.calls)).not.toContain("ada@example.com");
    err.mockRestore();
    vi.unstubAllEnvs();
  });
});
