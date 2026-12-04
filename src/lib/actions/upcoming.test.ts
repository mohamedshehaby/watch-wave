import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUserId, groupBy, episodeFindMany, statusFindMany, favoriteFindMany } = vi.hoisted(() => ({
  mockUserId: vi.fn(),
  groupBy: vi.fn(),
  episodeFindMany: vi.fn(),
  statusFindMany: vi.fn(),
  favoriteFindMany: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));
vi.mock("@/lib/db", () => ({
  default: {
    episodeWatch: { groupBy, findMany: episodeFindMany },
    watchStatus: { findMany: statusFindMany },
    favorite: { findMany: favoriteFindMany },
  },
}));

import { getFollowedShowIds, getWatchedEpisodeKeys } from "@/lib/actions/upcoming";
import { MAX_SHOWS } from "@/lib/upcoming";

const at = (day: number) => new Date(Date.UTC(2026, 11, day));
const reads = () => [groupBy, episodeFindMany, statusFindMany, favoriteFindMany].flatMap((f) => f.mock.calls);

beforeEach(() => {
  vi.clearAllMocks();
  mockUserId.mockResolvedValue("u1");
  groupBy.mockResolvedValue([]);
  episodeFindMany.mockResolvedValue([]);
  statusFindMany.mockResolvedValue([]);
  favoriteFindMany.mockResolvedValue([]);
});

describe("getFollowedShowIds", () => {
  it("merges watched episodes, any watch status and favorites, latest activity first, once each", async () => {
    groupBy.mockResolvedValue([
      { showId: 1, _max: { watchedAt: at(3) } },
      { showId: 2, _max: { watchedAt: at(1) } },
    ]);
    statusFindMany.mockResolvedValue([
      { tmdbId: 2, updatedAt: at(5) },
      { tmdbId: 3, updatedAt: at(2) },
    ]);
    favoriteFindMany.mockResolvedValue([
      { tmdbId: 4, createdAt: at(4) },
      { tmdbId: 1, createdAt: at(0) },
    ]);
    expect(await getFollowedShowIds(10)).toEqual([2, 4, 1, 3]);
  });

  it("reads narrowly: one grouped row per show, tv rows of either status, each capped at the limit", async () => {
    await getFollowedShowIds(61);
    expect(groupBy).toHaveBeenCalledWith({
      by: ["showId"],
      where: { userId: "u1" },
      _max: { watchedAt: true },
      orderBy: { _max: { watchedAt: "desc" } },
      take: 61,
    });
    expect(statusFindMany).toHaveBeenCalledWith({
      where: { userId: "u1", mediaType: "tv" },
      select: { tmdbId: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 61,
    });
    expect(favoriteFindMany).toHaveBeenCalledWith({
      where: { userId: "u1", mediaType: "tv" },
      select: { tmdbId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 61,
    });
    expect(episodeFindMany).not.toHaveBeenCalled();
  });

  it("never asks a source for more than MAX_SHOWS + 1 rows, whatever the caller passes", async () => {
    await getFollowedShowIds(10_000);
    for (const f of [groupBy, statusFindMany, favoriteFindMany]) {
      expect(f.mock.calls[0][0]).toMatchObject({ take: MAX_SHOWS + 1 });
    }
  });

  it("returns at most `limit` ids", async () => {
    statusFindMany.mockResolvedValue([1, 2, 3].map((tmdbId) => ({ tmdbId, updatedAt: at(tmdbId) })));
    favoriteFindMany.mockResolvedValue([{ tmdbId: 9, createdAt: at(9) }]);
    expect(await getFollowedShowIds(2)).toEqual([9, 3]);
  });

  it("is empty and reads nothing signed out or for a bad limit", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await getFollowedShowIds(10)).toEqual([]);
    mockUserId.mockResolvedValue("u1");
    expect(await getFollowedShowIds(0)).toEqual([]);
    expect(await getFollowedShowIds(1.5)).toEqual([]);
    expect(reads()).toEqual([]);
  });
});

describe("getWatchedEpisodeKeys", () => {
  it("returns show:season:episode keys for the given shows, scoped to the user", async () => {
    episodeFindMany.mockResolvedValue([
      { showId: 1399, seasonNumber: 8, episodeNumber: 6 },
      { showId: 7, seasonNumber: 1, episodeNumber: 2 },
    ]);
    expect(await getWatchedEpisodeKeys([1399, 7])).toEqual(["1399:8:6", "7:1:2"]);
    expect(episodeFindMany).toHaveBeenCalledWith({
      where: { userId: "u1", showId: { in: [1399, 7] } },
      select: { showId: true, seasonNumber: true, episodeNumber: true },
    });
  });

  it("is empty and reads nothing for no shows or signed out", async () => {
    expect(await getWatchedEpisodeKeys([])).toEqual([]);
    mockUserId.mockResolvedValue(null);
    expect(await getWatchedEpisodeKeys([1])).toEqual([]);
    expect(reads()).toEqual([]);
  });

  it("rejects ids that are not positive integers, and more than MAX_SHOWS of them", async () => {
    await expect(getWatchedEpisodeKeys([0])).rejects.toThrow();
    await expect(getWatchedEpisodeKeys([1.5])).rejects.toThrow();
    await expect(getWatchedEpisodeKeys(Array.from({ length: MAX_SHOWS + 1 }, (_, i) => i + 1))).rejects.toThrow();
  });
});
