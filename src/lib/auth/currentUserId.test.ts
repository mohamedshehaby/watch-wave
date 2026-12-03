import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetServerSession, mockFindUniqueUser } = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockFindUniqueUser: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mockGetServerSession }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({ default: { user: { findUnique: mockFindUniqueUser } } }));

import { currentUserId } from "@/lib/auth/currentUserId";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("currentUserId", () => {
  it("returns null when there is no session, without touching the db", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await currentUserId()).toBeNull();
    expect(mockFindUniqueUser).not.toHaveBeenCalled();
  });
  it("returns null, without touching the db, when the session carries no id (defensive: next-auth v4 always sets sub)", async () => {
    mockGetServerSession.mockResolvedValue({ user: { name: "Ada", email: "a@b.com" } });
    expect(await currentUserId()).toBeNull();
    expect(mockFindUniqueUser).not.toHaveBeenCalled();
  });
  it("returns null when the session's user row no longer exists (deleted account)", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue(null);
    expect(await currentUserId()).toBeNull();
  });
  it("returns the user id", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    expect(await currentUserId()).toBe("user1");
    expect(mockFindUniqueUser).toHaveBeenCalledWith({ where: { id: "user1" }, select: { id: true } });
  });
});
