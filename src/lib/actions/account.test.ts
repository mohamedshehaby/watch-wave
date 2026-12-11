import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCurrentUserId,
  mockFindUnique,
  mockUpdate,
  mockDelete,
  mockFavoriteCount,
  mockWatchStatusCount,
  mockRatingCount,
} = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  mockFindUnique: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockFavoriteCount: vi.fn(),
  mockWatchStatusCount: vi.fn(),
  mockRatingCount: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({
  default: {
    user: { findUnique: mockFindUnique, update: mockUpdate, delete: mockDelete },
    favorite: { count: mockFavoriteCount },
    watchStatus: { count: mockWatchStatusCount },
    rating: { count: mockRatingCount },
  },
}));

import { deleteAccount, getLibraryCounts, updateName } from "@/lib/actions/account";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("updateName", () => {
  it("strips NUL, which Postgres would refuse, and treats a NUL-only name as invalid", async () => {
    mockCurrentUserId.mockResolvedValue("u1");
    expect(await updateName({ name: "A\0da" })).toEqual({ name: "Ada" });
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: "u1" }, data: { name: "Ada" } });
    expect(await updateName({ name: "\0" })).toEqual({ error: "invalid" });
  });

  it("returns unauthenticated without writing", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await updateName({ name: "Ada" })).toEqual({ error: "unauthenticated" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("trims and stores the name", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName({ name: "  Ada  " })).toEqual({ name: "Ada" });
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: "user1" }, data: { name: "Ada" } });
  });
  it.each(["", "   ", "x".repeat(51)])("rejects %j as invalid without writing", async (name) => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName({ name })).toEqual({ error: "invalid" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe("deleteAccount", () => {
  it("returns unauthenticated without deleting", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await deleteAccount({ confirmEmail: "ada@example.com" })).toEqual({ error: "unauthenticated" });
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
  it("returns mismatch and deletes nothing when the email differs", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "ada@example.com" });
    expect(await deleteAccount({ confirmEmail: "bob@example.com" })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it("accepts the email in another case with surrounding spaces and deletes the user", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "Ada@Example.com" });
    expect(await deleteAccount({ confirmEmail: " ada@example.COM " })).toEqual({ ok: true });
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: "user1" } });
  });
});

describe("hardening", () => {
  it("looks the user up by the current user id", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    await deleteAccount({ confirmEmail: "a@b.com" });
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { id: "user1" }, select: { email: true } });
  });
  it("returns mismatch for a user with null email", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: null });
    expect(await deleteAccount({ confirmEmail: "" })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it("returns mismatch for whitespace-only confirmEmail", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: null });
    expect(await deleteAccount({ confirmEmail: "   " })).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it.each([null, undefined, {}, { confirmEmail: 5 }, { confirmEmail: null }])("deleteAccount(%j) does not throw", async (input) => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    expect(await deleteAccount(input as any)).toEqual({ error: "mismatch" });
    expect(mockDelete).not.toHaveBeenCalled();
  });
  it.each([null, undefined, {}, { name: 5 }, { name: null }])("updateName(%j) does not throw", async (input) => {
    mockCurrentUserId.mockResolvedValue("user1");
    expect(await updateName(input as any)).toEqual({ error: "invalid" });
    expect(mockUpdate).not.toHaveBeenCalled();
  });
  it("treats P2025 on delete as success", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    mockDelete.mockRejectedValue({ code: "P2025" });
    expect(await deleteAccount({ confirmEmail: "a@b.com" })).toEqual({ ok: true });
  });
  it("rethrows other delete errors", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFindUnique.mockResolvedValue({ email: "a@b.com" });
    mockDelete.mockRejectedValue(new Error("boom"));
    await expect(deleteAccount({ confirmEmail: "a@b.com" })).rejects.toThrow("boom");
  });
});

describe("getLibraryCounts", () => {
  it("returns zeros when signed out without querying", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getLibraryCounts()).toEqual({ favorites: 0, watchlist: 0, watched: 0, ratings: 0 });
    expect(mockFavoriteCount).not.toHaveBeenCalled();
  });
  it("counts each table for the user, splitting WatchStatus by status", async () => {
    mockCurrentUserId.mockResolvedValue("user1");
    mockFavoriteCount.mockResolvedValue(3);
    mockWatchStatusCount.mockImplementation(({ where }) => Promise.resolve(where.status === "WATCHLIST" ? 12 : 48));
    mockRatingCount.mockResolvedValue(7);
    expect(await getLibraryCounts()).toEqual({ favorites: 3, watchlist: 12, watched: 48, ratings: 7 });
    expect(mockFavoriteCount).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(mockRatingCount).toHaveBeenCalledWith({ where: { userId: "user1" } });
    expect(mockWatchStatusCount).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHLIST" } });
    expect(mockWatchStatusCount).toHaveBeenCalledWith({ where: { userId: "user1", status: "WATCHED" } });
  });
});
