import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetServerSession, mockFindUniqueUser } = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockFindUniqueUser: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mockGetServerSession }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({ default: { user: { findUnique: mockFindUniqueUser } } }));

import { currentAccount, currentUserId, predatesPasswordChange } from "@/lib/auth/currentUserId";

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
    expect(mockFindUniqueUser).toHaveBeenCalledTimes(1);
    expect(mockFindUniqueUser).toHaveBeenCalledWith({ where: { id: "user1" }, select: { id: true, passwordChangedAt: true, emailVerified: true } });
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

describe("currentAccount", () => {
  it("answers the id and whether the email is verified, from one lookup", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1", passwordChangedAt: null, emailVerified: new Date(1_000) });
    expect(await currentAccount()).toEqual({ id: "user1", emailVerified: true });
    expect(mockFindUniqueUser).toHaveBeenCalledTimes(1);
  });
  it("counts a missing verification date as unverified, a Google-only account's included", async () => {
    // next-auth creates an OAuth user with `emailVerified: null`, and nothing stamps it afterwards.
    mockGetServerSession.mockResolvedValue({ user: { id: "user1" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1", passwordChangedAt: null, emailVerified: null });
    expect(await currentAccount()).toEqual({ id: "user1", emailVerified: false });
  });
  it("is null where currentUserId is: signed out, a deleted account, a session older than the password", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await currentAccount()).toBeNull();
    mockGetServerSession.mockResolvedValue({ user: { id: "user1" }, issuedAt: 1_000 });
    mockFindUniqueUser.mockResolvedValue(null);
    expect(await currentAccount()).toBeNull();
    mockFindUniqueUser.mockResolvedValue({ id: "user1", passwordChangedAt: new Date(1_001_000), emailVerified: new Date(1_000) });
    expect(await currentAccount()).toBeNull();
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
