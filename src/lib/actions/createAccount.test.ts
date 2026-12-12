import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindUnique, mockFindFirst, mockCreate, mockRedirect, mockSendVerification, afterCallbacks } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockFindFirst: vi.fn(),
  mockCreate: vi.fn(),
  mockRedirect: vi.fn(),
  mockSendVerification: vi.fn(),
  afterCallbacks: [] as (() => unknown)[],
}));

vi.mock("@/lib/db", () => ({
  default: { user: { findUnique: mockFindUnique, findFirst: mockFindFirst, create: mockCreate } },
}));
vi.mock("bcrypt", () => ({
  default: { hash: vi.fn().mockResolvedValue("hashed") },
}));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => afterCallbacks.push(fn) }));
vi.mock("@/lib/auth/findUserByEmail", () => ({ findUserByEmail: mockFindFirst }));
const mockAllowSignUp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/authTokens", () => ({ allowSignUp: mockAllowSignUp }));
vi.mock("@/lib/authEmails", () => ({
  sendVerificationEmail: mockSendVerification,
  clientIp: async () => "203.0.113.9",
  logFailure: (what: string, err: unknown) => {
    const { name, code } = (err ?? {}) as { name?: string; code?: string };
    console.error(`${what} failed`, { name, code });
  },
}));

import { createAccount } from "./createAccount";

function form(fields: { name: string; email: string; password: string }) {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const valid = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  password: "correct-horse",
};

beforeEach(() => {
  vi.clearAllMocks();
  afterCallbacks.length = 0;
  mockAllowSignUp.mockResolvedValue(true);
});

describe("createAccount rate limit", () => {
  it("checks the client IP before looking the email up", async () => {
    mockFindFirst.mockResolvedValue(null);
    await createAccount({ errors: {} }, form(valid));
    expect(mockAllowSignUp).toHaveBeenCalledWith("203.0.113.9");
    expect(mockAllowSignUp.mock.invocationCallOrder[0]).toBeLessThan(mockFindFirst.mock.invocationCallOrder[0]);
  });

  it.each([["a taken email", { id: "x" }], ["a free email", null]])(
    "throttled: answers %s with the same rate-limit message and creates nothing",
    async (_label, existing) => {
      mockAllowSignUp.mockResolvedValue(false);
      mockFindFirst.mockResolvedValue(existing);
      expect(await createAccount({ errors: {} }, form(valid))).toEqual({ errors: { _form: ["tooManyAttempts"] } });
      expect(mockFindFirst).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    },
  );

  it("fails closed with a generic message, logging no email, if the throttle throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockAllowSignUp.mockRejectedValue(Object.assign(new Error("db down: ada@example.com"), { code: "P1001" }));
    expect(await createAccount({ errors: {} }, form(valid))).toEqual({
      errors: { _form: ["failed"] },
    });
    expect(mockFindFirst).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalled();
    expect(JSON.stringify(err.mock.calls)).not.toContain("ada@example.com");
    err.mockRestore();
  });

  it("does not count a submission that fails validation", async () => {
    await createAccount({ errors: {} }, form({ ...valid, email: "nope" }));
    expect(mockAllowSignUp).not.toHaveBeenCalled();
  });
});

describe("createAccount", () => {
  it("creates the user and returns success without redirecting", async () => {
    mockFindFirst.mockResolvedValue(null);
    expect(await createAccount({ errors: {} }, form(valid))).toEqual({
      errors: {},
      success: true,
    });
    expect(mockCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: "ada@example.com",
        name: "Ada Lovelace",
        hashedPassword: "hashed",
      }),
    });
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("leaves the new account unverified and sends one verification email after the response", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9", email: "ada@example.com" });
    await createAccount({ errors: {} }, form(valid));
    expect(mockCreate.mock.calls[0][0].data).not.toHaveProperty("emailVerified");
    expect(mockSendVerification).not.toHaveBeenCalled();
    for (const fn of afterCallbacks.splice(0)) await fn();
    expect(mockSendVerification).toHaveBeenCalledTimes(1);
    // The client IP is captured before the response and passed on, so the send is throttled per IP too.
    expect(mockSendVerification).toHaveBeenCalledWith("u9", "ada@example.com", "203.0.113.9", "en");
  });

  it.each([
    ["ar", "ar"],
    ["fr", "en"],
    [{ evil: true }, "en"],
  ])("sends the verification email in the form's language (%j -> %s)", async (sent, used) => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9", email: "ada@example.com" });
    await createAccount({ errors: {} }, form(valid), sent);
    for (const fn of afterCallbacks.splice(0)) await fn();
    expect(mockSendVerification).toHaveBeenCalledWith("u9", "ada@example.com", "203.0.113.9", used);
  });

  it("stores a new email trimmed and lowercased, and checks for an existing one case-insensitively", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9" });
    await createAccount({ errors: {} }, form({ ...valid, email: "  Ada@Example.COM " }));
    expect(mockFindFirst).toHaveBeenCalledWith("ada@example.com");
    expect(mockCreate.mock.calls[0][0].data.email).toBe("ada@example.com");
  });

  it("refuses a case variant of an existing (legacy mixed-case) email", async () => {
    mockFindFirst.mockResolvedValue({ id: "legacy" });
    const result = await createAccount({ errors: {} }, form({ ...valid, email: "ADA@example.com" }));
    expect(result).toEqual({ errors: { _form: ["emailExists"] } });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("sends no verification email when the insert fails", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockRejectedValue(new Error("boom"));
    await createAccount({ errors: {} }, form(valid));
    expect(afterCallbacks).toHaveLength(0);
  });

  it("returns the emailExists code with no success flag and creates nothing", async () => {
    mockFindFirst.mockResolvedValue({ id: "u1" });
    const result = await createAccount({ errors: {} }, form(valid));
    expect(result).toEqual({ errors: { _form: ["emailExists"] } });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns field errors for invalid input without touching the db", async () => {
    const result = await createAccount(
      { errors: {} },
      form({ ...valid, password: "short" }),
    );
    expect(result.errors.password).toEqual([
      "passwordTooShort",
    ]);
    expect(result.success).toBeUndefined();
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  // A name is a name: "Ada", "Mohamed" and "Li" were refused by a rule that demanded 8 characters.
  it.each(["Ada", "Mohamed", "Li"])("accepts the short real name %s", async (name) => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9" });
    expect(await createAccount({ errors: {} }, form({ ...valid, name }))).toEqual({ errors: {}, success: true });
    expect(mockCreate.mock.calls[0][0].data.name).toBe(name);
  });

  it("trims the name, and refuses a blank or over-long one with a field error", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9" });
    await createAccount({ errors: {} }, form({ ...valid, name: "  Ada  " }));
    expect(mockCreate.mock.calls[0][0].data.name).toBe("Ada");
    expect((await createAccount({ errors: {} }, form({ ...valid, name: "   " }))).errors.name).toEqual(["nameTooShort"]);
    expect((await createAccount({ errors: {} }, form({ ...valid, name: "x".repeat(51) }))).errors.name).toEqual([
      "nameTooLong",
    ]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("strips NUL from the name, which Postgres would refuse", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9" });
    expect(await createAccount({ errors: {} }, form({ ...valid, name: "A\0da" }))).toEqual({ errors: {}, success: true });
    expect(mockCreate.mock.calls[0][0].data.name).toBe("Ada");
    expect((await createAccount({ errors: {} }, form({ ...valid, name: "\0" }))).errors.name).toEqual(["nameTooShort"]);
  });

  it.each([
    ["a refused field", { ...valid, name: " " }, null],
    ["a taken email", valid, { id: "u1" }],
    ["success", valid, null],
  ])("never returns the password (%s)", async (_l, fields, existing) => {
    mockFindFirst.mockResolvedValue(existing);
    mockCreate.mockResolvedValue({ id: "u9" });
    expect(JSON.stringify(await createAccount({ errors: {} }, form(fields)))).not.toContain(valid.password);
  });

  it("answers the generic message, logging no email, when the email lookup throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindFirst.mockRejectedValue(Object.assign(new Error("db down: ada@example.com"), { code: "P1001" }));
    expect(await createAccount({ errors: {} }, form(valid))).toEqual({
      errors: { _form: ["failed"] },
    });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith("sign-up failed", { name: "Error", code: "P1001" });
    expect(JSON.stringify(err.mock.calls)).not.toContain("ada@example.com");
    err.mockRestore();
  });

  it("returns a generic message, never the raw error, when the insert fails", async () => {
    mockFindFirst.mockResolvedValue(null);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockCreate.mockRejectedValue(
      Object.assign(new Error("Unique constraint failed on the fields: (`email`) ada@example.com"), { code: "P2002" }),
    );
    expect(await createAccount({ errors: {} }, form(valid))).toEqual({
      errors: { _form: ["failed"] },
    });
    // Logged by name and code only, so the owner can see why in the server log without it naming anyone.
    expect(err).toHaveBeenCalledWith("sign-up failed", { name: "Error", code: "P2002" });
    expect(JSON.stringify(err.mock.calls)).not.toContain("ada@example.com");
    err.mockRestore();
  });
});
