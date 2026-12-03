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
  it("leaves id undefined for a token with no subject", async () => {
    const out = await authOptions.callbacks!.session!({ session: { ...session, user: { ...session.user } }, token: {} } as never);
    expect((out.user as { id?: string }).id).toBeUndefined();
  });
});
