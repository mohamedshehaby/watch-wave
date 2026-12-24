import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  afterCallbacks: [] as (() => unknown)[],
  headers: new Map<string, string>(),
  db: {
    user: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    authToken: { deleteMany: vi.fn(), findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
  sendEmail: vi.fn(),
  issueToken: vi.fn(),
  consumeToken: vi.fn(),
  allowAuthEmail: vi.fn(),
  allowPasswordNotice: vi.fn(),
  clearSignInFailures: vi.fn(),
  hash: vi.fn(),
  currentUserId: vi.fn(),
  findUserByEmail: vi.fn(),
}));

vi.mock("next/server", () => ({ after: (fn: () => unknown) => m.afterCallbacks.push(fn) }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => m.headers.get(k) ?? null }) }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/authTokens", async (orig) => ({
  isWellFormedToken: (await orig<typeof import("@/lib/authTokens")>()).isWellFormedToken,
  hashToken: (await orig<typeof import("@/lib/authTokens")>()).hashToken,
  issueToken: m.issueToken,
  consumeToken: m.consumeToken,
  allowAuthEmail: m.allowAuthEmail,
  allowPasswordNotice: m.allowPasswordNotice,
  clearSignInFailures: m.clearSignInFailures,
}));
vi.mock("bcrypt", () => ({ default: { hash: m.hash } }));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/auth/findUserByEmail", () => ({ findUserByEmail: m.findUserByEmail }));

import { requestPasswordReset, resendVerification, resetPassword } from "./passwordReset";
import { hashToken } from "@/lib/authTokens";

const TOKEN = "T".repeat(43);

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

/** Runs what the action deferred with after(), i.e. what happens once the response has gone. */
async function runAfter() {
  const pending = m.afterCallbacks.splice(0);
  for (const fn of pending) await fn();
}

beforeEach(() => {
  vi.resetAllMocks();
  m.afterCallbacks.length = 0;
  m.headers.clear();
  m.headers.set("x-forwarded-for", "203.0.113.9, 10.0.0.1");
  m.allowAuthEmail.mockResolvedValue(true);
  m.issueToken.mockResolvedValue(TOKEN);
  m.sendEmail.mockResolvedValue(true);
  m.hash.mockResolvedValue("new-hash");
  // Interactive transaction: run the callback with the same mocked client as `tx`.
  m.db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(m.db));
  m.db.authToken.findUnique.mockResolvedValue({ id: "t1" });
  m.db.user.update.mockResolvedValue({ email: "Ada@Example.com" });
  m.clearSignInFailures.mockResolvedValue(undefined);
});

const GENERIC = { sent: true };

describe("requestPasswordReset", () => {
  const known = { id: "u1", email: "Ada@Example.com", hashedPassword: "$2b$10$x" };

  it("answers before looking anything up, so timing cannot reveal whether the account exists", async () => {
    expect(await requestPasswordReset({}, form({ email: "ada@example.com" }))).toEqual(GENERIC);
    expect(m.findUserByEmail).not.toHaveBeenCalled();
    expect(m.allowAuthEmail).not.toHaveBeenCalled();
    expect(m.afterCallbacks).toHaveLength(1);
  });

  it("emails a reset link built from siteUrl() to a password account, matching the email case-insensitively", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
    m.findUserByEmail.mockResolvedValue(known);
    expect(await requestPasswordReset({}, form({ email: " ada@example.com " }))).toEqual(GENERIC);
    await runAfter();
    expect(m.findUserByEmail).toHaveBeenCalledWith("ada@example.com");
    expect(m.allowAuthEmail).toHaveBeenCalledWith({ email: "ada@example.com", ip: "203.0.113.9" });
    expect(m.issueToken).toHaveBeenCalledWith("u1", "RESET_PASSWORD");
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    const mail = m.sendEmail.mock.calls[0][0];
    expect(mail.to).toBe("Ada@Example.com");
    expect(mail.text).toContain(`https://watch.example/auth/reset?token=${TOKEN}`);
    vi.unstubAllEnvs();
  });

  it("writes the reset email, and its link, in the form's language", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
    m.findUserByEmail.mockResolvedValue(known);
    expect(await requestPasswordReset({}, form({ email: "ada@example.com", locale: "ar" }))).toEqual(GENERIC);
    await runAfter();
    const mail = m.sendEmail.mock.calls[0][0];
    expect(mail.subject).toBe("إعادة تعيين كلمة مرورك على Watch Wave");
    expect(mail.text).toContain(`https://watch.example/ar/auth/reset?token=${TOKEN}`);
    expect(mail.text).toContain("افتح هذا الرابط خلال ساعة واحدة");
    vi.unstubAllEnvs();
  });

  it("answers an Arabic visitor exactly as an English one, whatever the account is", async () => {
    for (const user of [known, { ...known, hashedPassword: null }, null]) {
      m.findUserByEmail.mockResolvedValue(user);
      expect(await requestPasswordReset({}, form({ email: "ada@example.com", locale: "ar" }))).toEqual(GENERIC);
    }
  });

  it("treats a locale it does not know as English", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
    m.findUserByEmail.mockResolvedValue(known);
    await requestPasswordReset({}, form({ email: "ada@example.com", locale: "//evil.example" }));
    await runAfter();
    const mail = m.sendEmail.mock.calls[0][0];
    expect(mail.subject).toBe("Reset your Watch Wave password");
    expect(mail.text).toContain(`https://watch.example/auth/reset?token=${TOKEN}`);
    expect(mail.text).not.toContain("evil");
    vi.unstubAllEnvs();
  });

  it("gives an unknown email the same answer and sends nothing", async () => {
    m.findUserByEmail.mockResolvedValue(null);
    expect(await requestPasswordReset({}, form({ email: "nobody@example.com" }))).toEqual(GENERIC);
    await runAfter();
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(m.issueToken).not.toHaveBeenCalled();
  });

  it("gives an OAuth-only account the same answer and emails it a no-password notice, with no token", async () => {
    m.findUserByEmail.mockResolvedValue({ ...known, hashedPassword: null });
    expect(await requestPasswordReset({}, form({ email: "ada@example.com" }))).toEqual(GENERIC);
    await runAfter();
    expect(m.issueToken).not.toHaveBeenCalled();
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    expect(m.sendEmail.mock.calls[0][0].text).not.toContain("token=");
    expect(m.sendEmail.mock.calls[0][0].text).toMatch(/Google/);
  });

  it("gives a throttled request the same answer and neither looks up nor sends", async () => {
    m.allowAuthEmail.mockResolvedValue(false);
    expect(await requestPasswordReset({}, form({ email: "ada@example.com" }))).toEqual(GENERIC);
    await runAfter();
    expect(m.findUserByEmail).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("throttles by email alone when no client IP header is present", async () => {
    m.headers.clear();
    m.findUserByEmail.mockResolvedValue(null);
    await requestPasswordReset({}, form({ email: "ada@example.com" }));
    await runAfter();
    expect(m.allowAuthEmail).toHaveBeenCalledWith({ email: "ada@example.com", ip: null });
  });

  it("swallows a database failure after the response, logging no email or token", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.findUserByEmail.mockRejectedValue(Object.assign(new Error("db at host ada@example.com"), { code: "P1001" }));
    expect(await requestPasswordReset({}, form({ email: "ada@example.com" }))).toEqual(GENERIC);
    await expect(runAfter()).resolves.toBeUndefined();
    expect(JSON.stringify(err.mock.calls)).not.toMatch(/ada@example|TTTT/);
    err.mockRestore();
  });

  it("rejects a malformed email up front (this reveals nothing about accounts)", async () => {
    const res = await requestPasswordReset({}, form({ email: "not-an-email" }));
    expect(res.error).toBe("emailInvalid");
    expect(res.sent).toBeUndefined();
    expect(m.afterCallbacks).toHaveLength(0);
  });
});

describe("resetPassword", () => {
  it("rejects a password that breaks the sign-up rule before consuming the token", async () => {
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "short" }));
    expect(res.errors.password).toEqual(["passwordTooShort"]);
    expect(m.consumeToken).not.toHaveBeenCalled();
  });

  it("refuses a malformed token without hashing or touching the db", async () => {
    const res = await resetPassword({ errors: {} }, form({ token: "bogus", password: "a-new-password" }));
    expect(res.errors._form).toEqual(["invalidLink"]);
    expect(m.hash).not.toHaveBeenCalled();
    expect(m.consumeToken).not.toHaveBeenCalled();
  });

  it("refuses an invalid, used or expired link with one message", async () => {
    m.consumeToken.mockResolvedValue(null);
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(res.done).toBeUndefined();
    expect(res.errors._form).toEqual(["invalidLink"]);
    expect(m.db.user.update).not.toHaveBeenCalled();
  });

  it("refuses an unknown token before hashing the password (cheap hash lookup first)", async () => {
    m.db.authToken.findUnique.mockResolvedValue(null);
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(res.errors._form).toEqual(["invalidLink"]);
    expect(m.db.authToken.findUnique).toHaveBeenCalledWith({ where: { tokenHash: hashToken(TOKEN) }, select: { id: true } });
    expect(m.hash).not.toHaveBeenCalled();
    expect(m.consumeToken).not.toHaveBeenCalled();
  });

  it("consumes the token and writes the hash, passwordChangedAt and emailVerified in one transaction, deleting the user's reset tokens", async () => {
    m.consumeToken.mockResolvedValue("u1");
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(res).toEqual({ done: true, errors: {} });
    expect(m.db.$transaction).toHaveBeenCalledTimes(1);
    // consumed with the transaction client, so a failed write rolls the consumption back
    expect(m.consumeToken).toHaveBeenCalledWith(TOKEN, "RESET_PASSWORD", m.db);
    expect(m.hash).toHaveBeenCalledWith("a-new-password", 10);
    const { where, data } = m.db.user.update.mock.calls[0][0];
    expect(where).toEqual({ id: "u1" });
    expect(data.hashedPassword).toBe("new-hash");
    expect(data.passwordChangedAt).toBeInstanceOf(Date);
    expect(m.db.user.updateMany).toHaveBeenCalledWith({ where: { id: "u1", emailVerified: null }, data: { emailVerified: data.passwordChangedAt } });
    expect(m.db.authToken.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", purpose: "RESET_PASSWORD" } });
  });

  it("tells the owner by email after the response, in the language of the form's hidden locale field", async () => {
    m.consumeToken.mockResolvedValue("u1");
    m.allowPasswordNotice.mockResolvedValue(true);
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password", locale: "ar" }));
    expect(res).toEqual({ done: true, errors: {} });
    expect(m.sendEmail).not.toHaveBeenCalled();
    await runAfter();
    expect(m.allowPasswordNotice).toHaveBeenCalledWith("Ada@Example.com");
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    expect(m.sendEmail.mock.calls[0][0]).toMatchObject({ to: "Ada@Example.com", subject: "تغيّرت كلمة مرورك على Watch Wave" });
  });

  it("sends no notice for a refused reset, and refuses a new password over 72 bytes", async () => {
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a".repeat(73) }));
    expect(res.errors.password).toEqual(["passwordTooLong"]);
    expect(m.hash).not.toHaveBeenCalled();
    m.consumeToken.mockResolvedValue(null);
    await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(m.afterCallbacks).toHaveLength(0);
  });

  it("clears the account's sign-in throttle after the reset commits, so a locked-out user can recover", async () => {
    let committed = false;
    m.consumeToken.mockResolvedValue("u1");
    m.db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      const out = await fn(m.db);
      committed = true;
      return out;
    });
    m.clearSignInFailures.mockImplementation(async () => expect(committed).toBe(true));
    await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(m.clearSignInFailures).toHaveBeenCalledWith("Ada@Example.com");
  });

  it("still succeeds when clearing the sign-in throttle fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.consumeToken.mockResolvedValue("u1");
    m.clearSignInFailures.mockRejectedValue(new Error("db down"));
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(res).toEqual({ done: true, errors: {} });
    err.mockRestore();
  });

  it("does not clear the throttle for a refused link", async () => {
    m.consumeToken.mockResolvedValue(null);
    await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(m.clearSignInFailures).not.toHaveBeenCalled();
  });

  it("does not consume outside the transaction: a failed write leaves the link usable", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    let committed = false;
    m.consumeToken.mockResolvedValue("u1");
    m.db.user.update.mockRejectedValue(new Error("write failed"));
    m.db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      await fn(m.db);
      committed = true;
    });
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(committed).toBe(false);
    expect(m.consumeToken.mock.calls[0][2]).toBe(m.db);
    expect(res.errors._form).toEqual(["failed"]);
    err.mockRestore();
  });

  it("answers generically, never with the raw error, if the write fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.consumeToken.mockResolvedValue("u1");
    m.db.$transaction.mockRejectedValue(new Error("connection to db-host failed"));
    const res = await resetPassword({ errors: {} }, form({ token: TOKEN, password: "a-new-password" }));
    expect(res.errors._form).toEqual(["failed"]);
    err.mockRestore();
  });
});

describe("resendVerification", () => {
  const unverified = { email: "ada@example.com", hashedPassword: "h", emailVerified: null };

  it("is unauthenticated when signed out", async () => {
    m.currentUserId.mockResolvedValue(null);
    expect(await resendVerification("en")).toEqual({ error: "unauthenticated" });
    expect(m.afterCallbacks).toHaveLength(0);
  });

  it("sends a fresh verification link to an unverified password account", async () => {
    m.currentUserId.mockResolvedValue("u1");
    m.db.user.findUnique.mockResolvedValue(unverified);
    expect(await resendVerification("en")).toEqual(GENERIC);
    await runAfter();
    expect(m.allowAuthEmail).toHaveBeenCalledWith({ email: "ada@example.com", ip: "203.0.113.9" });
    expect(m.issueToken).toHaveBeenCalledWith("u1", "VERIFY_EMAIL");
    expect(m.sendEmail.mock.calls[0][0].text).toContain(`/auth/verify?token=${TOKEN}`);
  });

  it("keeps the link on the language the visitor is reading, and takes nothing else from the client", async () => {
    m.currentUserId.mockResolvedValue("u1");
    m.db.user.findUnique.mockResolvedValue(unverified);
    await resendVerification("ar");
    await runAfter();
    expect(m.sendEmail.mock.calls[0][0].text).toContain(`/ar/auth/verify?token=${TOKEN}`);
    await resendVerification("../evil");
    await runAfter();
    expect(m.sendEmail.mock.calls[1][0].text).toContain(`/auth/verify?token=${TOKEN}`);
    expect(m.sendEmail.mock.calls[1][0].text).not.toContain("evil");
  });

  it.each([
    ["already verified", { ...unverified, emailVerified: new Date() }],
    ["OAuth-only", { ...unverified, hashedPassword: null }],
  ])("sends nothing for an %s account", async (_label, row) => {
    m.currentUserId.mockResolvedValue("u1");
    m.db.user.findUnique.mockResolvedValue(row);
    expect(await resendVerification("en")).toEqual(GENERIC);
    await runAfter();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing when throttled (the throttle lives in sendVerificationEmail)", async () => {
    m.currentUserId.mockResolvedValue("u1");
    m.db.user.findUnique.mockResolvedValue(unverified);
    m.allowAuthEmail.mockResolvedValue(false);
    await resendVerification("en");
    await runAfter();
    expect(m.issueToken).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });
});
