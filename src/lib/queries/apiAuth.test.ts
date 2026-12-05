import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSession, mockFindUnique, mockRedirect } = vi.hoisted(() => ({
  mockSession: vi.fn(),
  mockFindUnique: vi.fn(),
  mockRedirect: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mockSession }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("@/lib/db", () => ({ default: { user: { findUnique: mockFindUnique } } }));

import { getCurrentUser } from "./apiAuth";

beforeEach(() => vi.resetAllMocks());

describe("getCurrentUser", () => {
  it("returns null without querying when signed out", async () => {
    mockSession.mockResolvedValue(null);
    expect(await getCurrentUser()).toBeNull();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("returns null without querying when the session carries no id (defensive: next-auth v4 always sets sub)", async () => {
    mockSession.mockResolvedValue({ user: { email: "a@b.com" } });
    expect(await getCurrentUser()).toBeNull();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("returns null, and never redirects, when the session's user row is gone", async () => {
    mockSession.mockResolvedValue({ user: { id: "u1", email: "a@b.com" } });
    mockFindUnique.mockResolvedValue(null);
    expect(await getCurrentUser()).toBeNull();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("never returns hashedPassword, only whether one exists", async () => {
    mockSession.mockResolvedValue({ user: { id: "u1", email: "a@b.com" } });
    mockFindUnique.mockResolvedValue({ id: "u1", name: "Ada", hashedPassword: "$2b$10$x", passwordChangedAt: null });
    const user = await getCurrentUser();
    expect(user).toEqual({ id: "u1", name: "Ada", hasPassword: true, passwordChangedAt: null });
    expect(JSON.stringify(user)).not.toContain("$2b$");
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { id: "u1" } });
  });

  it("passes the watch preferences through to the client user", async () => {
    mockSession.mockResolvedValue({ user: { id: "u1" } });
    mockFindUnique.mockResolvedValue({
      id: "u1",
      hashedPassword: null,
      passwordChangedAt: null,
      watchRegion: "GB",
      watchProviderIds: [8, 337],
    });
    expect(await getCurrentUser()).toMatchObject({ watchRegion: "GB", watchProviderIds: [8, 337] });
  });

  it("reports hasPassword false for an OAuth-only user", async () => {
    mockSession.mockResolvedValue({ user: { id: "u1" } });
    mockFindUnique.mockResolvedValue({ id: "u1", hashedPassword: null, passwordChangedAt: null });
    expect((await getCurrentUser())?.hasPassword).toBe(false);
  });

  it("returns null when the session was issued before the password changed", async () => {
    mockSession.mockResolvedValue({ user: { id: "u1" }, issuedAt: 1_000 });
    mockFindUnique.mockResolvedValue({ id: "u1", hashedPassword: "h", passwordChangedAt: new Date(2_000_000) });
    expect(await getCurrentUser()).toBeNull();
  });
});
