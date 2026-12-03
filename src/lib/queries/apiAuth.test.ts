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

  it("omits hashedPassword from the query", async () => {
    mockSession.mockResolvedValue({ user: { id: "u1", email: "a@b.com" } });
    mockFindUnique.mockResolvedValue({ id: "u1", name: "Ada" });
    expect(await getCurrentUser()).toEqual({ id: "u1", name: "Ada" });
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: "u1" },
      omit: { hashedPassword: true },
    });
  });
});
