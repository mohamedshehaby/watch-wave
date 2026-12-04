import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindUser, mockCompare, mockAllowSignIn, mockClearFailures } = vi.hoisted(() => ({
  mockFindUser: vi.fn(),
  mockCompare: vi.fn(),
  mockAllowSignIn: vi.fn(),
  mockClearFailures: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ default: {} }));
vi.mock("@/lib/auth/findUserByEmail", () => ({ findUserByEmail: mockFindUser }));
vi.mock("bcrypt", () => ({ compare: mockCompare }));
vi.mock("@next-auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("@/lib/authTokens", () => ({ allowSignIn: mockAllowSignIn, clearSignInFailures: mockClearFailures }));
vi.mock("@/lib/authEmails", () => ({ clientIp: async () => "203.0.113.9" }));

import { authOptions, authorizeCredentials, INVALID_CREDENTIALS } from "./authOptions";
import { TOO_MANY_ATTEMPTS } from "@/lib/authSchemas";

const creds = { email: "a@b.com", password: "a-test-value" };
const row = { id: "u1", name: "Ada", email: "a@b.com", image: null, hashedPassword: "$2b$10$real" };

beforeEach(() => {
  vi.resetAllMocks();
  mockAllowSignIn.mockResolvedValue(true);
  mockClearFailures.mockResolvedValue(undefined);
});

describe("authorizeCredentials", () => {
  it("returns the user, without its hash, on a correct password", async () => {
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    expect(await authorizeCredentials(creds)).toEqual({ id: "u1", name: "Ada", email: "a@b.com", image: null });
    expect(mockCompare).toHaveBeenCalledWith("a-test-value", "$2b$10$real");
  });

  it("resolves the account through the shared case-insensitive resolver, once, with the typed email", async () => {
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    await authorizeCredentials({ email: "Bob@X.com", password: "x-test-value" });
    expect(mockFindUser).toHaveBeenCalledTimes(1);
    expect(mockFindUser).toHaveBeenCalledWith("Bob@X.com");
  });

  it("rejects a wrong password with the generic message", async () => {
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(INVALID_CREDENTIALS);
  });

  it("rejects an unknown email with the same message, after a dummy bcrypt compare", async () => {
    mockFindUser.mockResolvedValue(null);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(INVALID_CREDENTIALS);
    expect(mockCompare).toHaveBeenCalledTimes(1);
    expect(mockCompare.mock.calls[0][1]).toMatch(/^\$2[aby]\$10\$/);
  });

  it("rejects an OAuth-only user (no hashedPassword) the same way, even if compare were to pass", async () => {
    mockFindUser.mockResolvedValue({ ...row, hashedPassword: null });
    mockCompare.mockResolvedValue(true);
    await expect(authorizeCredentials(creds)).rejects.toThrow(INVALID_CREDENTIALS);
    expect(mockCompare).toHaveBeenCalledTimes(1);
  });

  it("rejects missing fields with the same message", async () => {
    await expect(authorizeCredentials({ email: "", password: "" })).rejects.toThrow(INVALID_CREDENTIALS);
    await expect(authorizeCredentials(undefined)).rejects.toThrow(INVALID_CREDENTIALS);
  });

  it("hides a database error behind the generic message and logs it without the credentials", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindUser.mockRejectedValue(new Error("Can't reach database server at `db-host.example.internal:5432`"));
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    expect(err).toHaveBeenCalled();
    const logged = JSON.stringify(err.mock.calls, (_k, v) => (v instanceof Error ? v.message : v));
    expect(logged).not.toContain(creds.email);
    expect(logged).not.toContain(creds.password);
    err.mockRestore();
  });

  it("hides a compare error (corrupt hash) behind the generic message", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockRejectedValue(new Error("Invalid salt version"));
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    err.mockRestore();
  });

  it("does not log an ordinary wrong-password failure", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("logs nothing", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    mockFindUser.mockResolvedValue(null);
    await authorizeCredentials(creds).catch(() => {});
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("authorizeCredentials rate limit", () => {
  it("checks the throttle with the typed email and the client IP before anything else", async () => {
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    await authorizeCredentials(creds);
    expect(mockAllowSignIn).toHaveBeenCalledWith("a@b.com", "203.0.113.9");
    expect(mockAllowSignIn.mock.invocationCallOrder[0]).toBeLessThan(mockFindUser.mock.invocationCallOrder[0]);
  });

  it.each([["an existing account", row], ["an unknown email", null]])(
    "throttled: rejects %s with the same rate-limit message, without a lookup or bcrypt",
    async (_label, user) => {
      mockAllowSignIn.mockResolvedValue(false);
      mockFindUser.mockResolvedValue(user);
      await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(TOO_MANY_ATTEMPTS));
      expect(mockFindUser).not.toHaveBeenCalled();
      expect(mockCompare).not.toHaveBeenCalled();
    },
  );

  it("clears the email's failure counter after a successful sign-in", async () => {
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    await authorizeCredentials(creds);
    expect(mockClearFailures).toHaveBeenCalledWith("a@b.com");
  });

  it("keeps the counter after a wrong password", async () => {
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(INVALID_CREDENTIALS);
    expect(mockClearFailures).not.toHaveBeenCalled();
  });

  it("still signs in if clearing the counter fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindUser.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    mockClearFailures.mockRejectedValue(new Error("db down"));
    expect(await authorizeCredentials(creds)).toMatchObject({ id: "u1" });
    err.mockRestore();
  });

  it("hides a throttle database error behind the generic message", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockAllowSignIn.mockRejectedValue(new Error("db down"));
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    expect(mockFindUser).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("session callback", () => {
  const session = { user: { name: "Ada", email: "a@b.com" }, expires: "x" };
  it("copies the JWT subject onto session.user.id", async () => {
    const out = await authOptions.callbacks!.session!({ session, token: { sub: "u1" } } as never);
    expect(out.user).toEqual({ name: "Ada", email: "a@b.com", id: "u1" });
  });
  it("copies the sign-in time (seconds) onto session.issuedAt, ignoring iat, which next-auth refreshes on every read", async () => {
    const out = await authOptions.callbacks!.session!({ session: { ...session, user: { ...session.user } }, token: { sub: "u1", iat: 9999, signedInAt: 1234 } } as never);
    expect((out as { issuedAt?: number }).issuedAt).toBe(1234);
  });
  it("leaves issuedAt undefined for a token minted before signedInAt existed", async () => {
    const out = await authOptions.callbacks!.session!({ session: { ...session, user: { ...session.user } }, token: { sub: "u1", iat: 9999 } } as never);
    expect((out as { issuedAt?: number }).issuedAt).toBeUndefined();
  });
  it("leaves id undefined for a token with no subject", async () => {
    const out = await authOptions.callbacks!.session!({ session: { ...session, user: { ...session.user } }, token: {} } as never);
    expect((out.user as { id?: string }).id).toBeUndefined();
  });
});

describe("jwt callback", () => {
  it("stamps signedInAt once, at sign-in", async () => {
    const before = Math.floor(Date.now() / 1000);
    const out = await authOptions.callbacks!.jwt!({ token: { sub: "u1" }, user: { id: "u1" } } as never);
    expect(out.signedInAt).toBeGreaterThanOrEqual(before);
  });
  it("keeps the original signedInAt on later reads", async () => {
    const out = await authOptions.callbacks!.jwt!({ token: { sub: "u1", signedInAt: 42 } } as never);
    expect(out.signedInAt).toBe(42);
  });
});
