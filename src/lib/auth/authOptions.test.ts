import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindUnique, mockCompare } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockCompare: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ default: { user: { findUnique: mockFindUnique } } }));
vi.mock("bcrypt", () => ({ compare: mockCompare }));
vi.mock("@next-auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));

import { authOptions, authorizeCredentials, INVALID_CREDENTIALS } from "./authOptions";

const creds = { email: "a@b.com", password: "a-test-value" };
const row = { id: "u1", name: "Ada", email: "a@b.com", image: null, hashedPassword: "$2b$10$real" };

beforeEach(() => vi.resetAllMocks());

describe("authorizeCredentials", () => {
  it("returns the user, without its hash, on a correct password", async () => {
    mockFindUnique.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    expect(await authorizeCredentials(creds)).toEqual({ id: "u1", name: "Ada", email: "a@b.com", image: null });
    expect(mockCompare).toHaveBeenCalledWith("a-test-value", "$2b$10$real");
  });

  it("looks a lowercase email up once, lowercased", async () => {
    mockFindUnique.mockResolvedValue(row);
    mockCompare.mockResolvedValue(true);
    await authorizeCredentials({ email: "a@b.com", password: "x-test-value" });
    expect(mockFindUnique).toHaveBeenCalledTimes(1);
    expect(mockFindUnique.mock.calls[0][0].where).toEqual({ email: "a@b.com" });
  });

  it("signs a new (lowercase-stored) user in whatever case they type", async () => {
    mockFindUnique.mockImplementation(({ where }) => Promise.resolve(where.email === "a@b.com" ? row : null));
    mockCompare.mockResolvedValue(true);
    expect(await authorizeCredentials({ email: " A@B.com ", password: "x-test-value" })).toMatchObject({ id: "u1" });
  });

  it("still signs in a legacy mixed-case user typing their email exactly as stored", async () => {
    const legacy = { ...row, id: "legacy", email: "Ada@B.com" };
    mockFindUnique.mockImplementation(({ where }) => Promise.resolve(where.email === "Ada@B.com" ? legacy : null));
    mockCompare.mockResolvedValue(true);
    expect(await authorizeCredentials({ email: "Ada@B.com", password: "x-test-value" })).toMatchObject({ id: "legacy" });
  });

  it("prefers the lowercase row when both exist, and runs both lookups for mixed-case input so timing is the same", async () => {
    const legacy = { ...row, id: "legacy", email: "Ada@B.com", hashedPassword: "$2b$10$legacy" };
    mockFindUnique.mockImplementation(({ where }) => Promise.resolve(where.email === "Ada@B.com" ? legacy : { ...row, email: "ada@b.com" }));
    mockCompare.mockResolvedValue(true);
    expect(await authorizeCredentials({ email: "Ada@B.com", password: "x-test-value" })).toMatchObject({ id: "u1" });
    expect(mockFindUnique).toHaveBeenCalledTimes(2);
  });

  it("an unknown mixed-case email still costs one dummy compare and gets the generic message", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials({ email: "No@Body.com", password: "x-test-value" })).rejects.toThrow(INVALID_CREDENTIALS);
    expect(mockFindUnique).toHaveBeenCalledTimes(2);
    expect(mockCompare).toHaveBeenCalledTimes(1);
  });

  it("rejects a wrong password with the generic message", async () => {
    mockFindUnique.mockResolvedValue(row);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(INVALID_CREDENTIALS);
  });

  it("rejects an unknown email with the same message, after a dummy bcrypt compare", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(INVALID_CREDENTIALS);
    expect(mockCompare).toHaveBeenCalledTimes(1);
    expect(mockCompare.mock.calls[0][1]).toMatch(/^\$2[aby]\$10\$/);
  });

  it("rejects an OAuth-only user (no hashedPassword) the same way, even if compare were to pass", async () => {
    mockFindUnique.mockResolvedValue({ ...row, hashedPassword: null });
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
    mockFindUnique.mockRejectedValue(new Error("Can't reach database server at `db-host.example.internal:5432`"));
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    expect(err).toHaveBeenCalled();
    const logged = JSON.stringify(err.mock.calls, (_k, v) => (v instanceof Error ? v.message : v));
    expect(logged).not.toContain(creds.email);
    expect(logged).not.toContain(creds.password);
    err.mockRestore();
  });

  it("hides a compare error (corrupt hash) behind the generic message", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindUnique.mockResolvedValue(row);
    mockCompare.mockRejectedValue(new Error("Invalid salt version"));
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    err.mockRestore();
  });

  it("does not log an ordinary wrong-password failure", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindUnique.mockResolvedValue(row);
    mockCompare.mockResolvedValue(false);
    await expect(authorizeCredentials(creds)).rejects.toThrow(new Error(INVALID_CREDENTIALS));
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("logs nothing", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    mockFindUnique.mockResolvedValue(null);
    await authorizeCredentials(creds).catch(() => {});
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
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
