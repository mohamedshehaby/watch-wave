import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindUnique, mockCreate, mockRedirect, mockSendVerification, afterCallbacks } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockCreate: vi.fn(),
  mockRedirect: vi.fn(),
  mockSendVerification: vi.fn(),
  afterCallbacks: [] as (() => unknown)[],
}));

vi.mock("@/lib/db", () => ({
  default: { user: { findUnique: mockFindUnique, create: mockCreate } },
}));
vi.mock("bcrypt", () => ({
  default: { hash: vi.fn().mockResolvedValue("hashed") },
}));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => afterCallbacks.push(fn) }));
vi.mock("@/lib/authEmails", () => ({ sendVerificationEmail: mockSendVerification }));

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
});

describe("createAccount", () => {
  it("creates the user and returns success without redirecting", async () => {
    mockFindUnique.mockResolvedValue(null);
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
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: "u9", email: "ada@example.com" });
    await createAccount({ errors: {} }, form(valid));
    expect(mockCreate.mock.calls[0][0].data).not.toHaveProperty("emailVerified");
    expect(mockSendVerification).not.toHaveBeenCalled();
    for (const fn of afterCallbacks.splice(0)) await fn();
    expect(mockSendVerification).toHaveBeenCalledTimes(1);
    expect(mockSendVerification).toHaveBeenCalledWith("u9", "ada@example.com");
  });

  it("sends no verification email when the insert fails", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockRejectedValue(new Error("boom"));
    await createAccount({ errors: {} }, form(valid));
    expect(afterCallbacks).toHaveLength(0);
  });

  it("returns 'Email already exists' with no success flag and creates nothing", async () => {
    mockFindUnique.mockResolvedValue({ id: "u1" });
    const result = await createAccount({ errors: {} }, form(valid));
    expect(result).toEqual({ errors: { _form: ["Email already exists"] } });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns field errors for invalid input without touching the db", async () => {
    const result = await createAccount(
      { errors: {} },
      form({ ...valid, password: "short" }),
    );
    expect(result.errors.password).toEqual([
      "Password must be at least 8 characters long",
    ]);
    expect(result.success).toBeUndefined();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("returns a generic message, never the raw error, when the insert fails", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockRejectedValue(new Error("Unique constraint failed on the fields: (`email`)"));
    expect(await createAccount({ errors: {} }, form(valid))).toEqual({
      errors: { _form: ["Could not create account. Please try again."] },
    });
  });
});
