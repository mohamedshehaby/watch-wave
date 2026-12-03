import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetServerSession, mockFindUniqueUser } = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockFindUniqueUser: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mockGetServerSession }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({ default: { user: { findUnique: mockFindUniqueUser } } }));

import { currentUserId, predatesPasswordChange } from "@/lib/auth/currentUserId";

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
    mockFindUniqueUser.mockResolvedValue({ id: "user1", passwordChangedAt: null });
    expect(await currentUserId()).toBe("user1");
    expect(mockFindUniqueUser).toHaveBeenCalledWith({ where: { id: "user1" }, select: { id: true, passwordChangedAt: true } });
  });
  it("returns null when the session was issued before the password changed", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1" }, issuedAt: 1_000 });
    mockFindUniqueUser.mockResolvedValue({ id: "user1", passwordChangedAt: new Date(1_001_000) });
    expect(await currentUserId()).toBeNull();
  });
  it("returns the id when the session was issued in or after the second of the change", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1" }, issuedAt: 1_001 });
    mockFindUniqueUser.mockResolvedValue({ id: "user1", passwordChangedAt: new Date(1_001_900) });
    expect(await currentUserId()).toBe("user1");
  });
});

describe("predatesPasswordChange", () => {
  it("is false when the password never changed", () => {
    expect(predatesPasswordChange(1, null)).toBe(false);
  });
  it("compares at second granularity", () => {
    expect(predatesPasswordChange(999, new Date(1_000_000))).toBe(true);
    expect(predatesPasswordChange(1_000, new Date(1_000_999))).toBe(false);
  });
  it("treats a session with no issue time as stale once the password has changed", () => {
    expect(predatesPasswordChange(undefined, new Date(1_000_000))).toBe(true);
  });
});
