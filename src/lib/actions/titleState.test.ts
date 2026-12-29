import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  status: vi.fn(),
  rating: vi.fn(),
  lists: vi.fn(),
  favorites: vi.fn(),
  note: vi.fn(),
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({
  default: {
    watchStatus: { findUnique: m.status },
    rating: { findUnique: m.rating },
    customList: { findMany: m.lists },
    favorite: { count: m.favorites },
    titleNote: { findUnique: m.note },
  },
}));

import { getTitleState } from "@/lib/actions/titleState";

const reads = [m.status, m.rating, m.lists, m.favorites, m.note];
const own = { userId_mediaType_tmdbId: { userId: "user1", mediaType: "tv", tmdbId: 51025 } };

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue("user1");
  m.status.mockResolvedValue(null);
  m.rating.mockResolvedValue(null);
  m.lists.mockResolvedValue([]);
  m.favorites.mockResolvedValue(0);
  m.note.mockResolvedValue(null);
});

describe("getTitleState", () => {
  it("is null signed out, without touching the db", async () => {
    m.currentUserId.mockResolvedValue(null);
    await expect(getTitleState("movie", 603, "user1")).resolves.toBeNull();
    for (const read of reads) expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ["person", 1, "user1"],
    ["movie", "1", "user1"],
    ["movie", 0, "user1"],
    ["movie", 1.5, "user1"],
    ["movie", 2147483648, "user1"],
    ["movie", { gt: 0 }, "user1"],
    ["movie", 1, { not: "" }],
  ])("refuses (%j, %j, %j) before the session and the database", async (mediaType, tmdbId, userId) => {
    await expect(getTitleState(mediaType as never, tmdbId as never, userId as never)).rejects.toThrow();
    expect(m.currentUserId).not.toHaveBeenCalled();
    for (const read of reads) expect(read).not.toHaveBeenCalled();
  });

  it("answers the empty state for a title the user has done nothing with", async () => {
    await expect(getTitleState("tv", 51025, "user1")).resolves.toEqual({
      status: null, rating: null, lists: [], favorite: false, note: { body: null, updatedAt: null },
    });
  });

  it("reads the session once and every part with the signed-in user's id", async () => {
    m.status.mockResolvedValue({ status: "WATCHED" });
    m.rating.mockResolvedValue({ value: 9 });
    m.lists.mockResolvedValue([
      { id: "a", name: "A", _count: { items: 2 }, items: [{ id: "i" }] },
      { id: "b", name: "B", _count: { items: 0 }, items: [] },
    ]);
    m.favorites.mockResolvedValue(1);
    m.note.mockResolvedValue({ body: "mine", updatedAt: new Date("2026-12-20T10:00:00.123Z") });

    await expect(getTitleState("tv", 51025, "user1")).resolves.toEqual({
      status: "watched",
      rating: 9,
      lists: [
        { id: "a", name: "A", itemCount: 2, hasTitle: true },
        { id: "b", name: "B", itemCount: 0, hasTitle: false },
      ],
      favorite: true,
      // With its version, to the millisecond: a save sends it back as the one it expects.
      note: { body: "mine", updatedAt: "2026-12-20T10:00:00.123Z" },
    });

    expect(m.currentUserId).toHaveBeenCalledTimes(1);
    expect(m.status).toHaveBeenCalledWith({ where: own, select: { status: true } });
    expect(m.rating).toHaveBeenCalledWith({ where: own, select: { value: true } });
    expect(m.lists).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        _count: { select: { items: true } },
        items: { where: { mediaType: "tv", tmdbId: 51025 }, select: { id: true }, take: 1 },
      },
    });
    expect(m.favorites).toHaveBeenCalledWith({ where: { userId: "user1", mediaType: "tv", tmdbId: 51025 } });
    expect(m.note).toHaveBeenCalledWith({ where: own, select: { body: true, updatedAt: true } });
  });

  it("maps WATCHLIST to 'watchlist'", async () => {
    m.status.mockResolvedValue({ status: "WATCHLIST" });
    expect((await getTitleState("tv", 51025, "user1"))?.status).toBe("watchlist");
  });

  it("never reads the note for a page opened as another account, and says so instead of 'no note'", async () => {
    m.currentUserId.mockResolvedValue("user2");
    m.rating.mockResolvedValue({ value: 4 });
    const state = await getTitleState("tv", 51025, "user1");
    expect(state?.note).toEqual({ error: "unauthenticated" });
    expect(m.note).not.toHaveBeenCalled();
    // The rest is the session's own, as the separate reads answered before.
    expect(state?.rating).toBe(4);
    expect(m.rating).toHaveBeenCalledWith({
      where: { userId_mediaType_tmdbId: { userId: "user2", mediaType: "tv", tmdbId: 51025 } },
      select: { value: true },
    });
  });
});
