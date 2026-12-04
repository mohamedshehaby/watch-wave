import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUserId, watchStatus, episodeWatch, rating, favorite } = vi.hoisted(() => ({
  mockUserId: vi.fn(),
  watchStatus: { findMany: vi.fn(), aggregate: vi.fn() },
  episodeWatch: { findMany: vi.fn(), aggregate: vi.fn() },
  rating: { findMany: vi.fn(), aggregate: vi.fn() },
  favorite: { count: vi.fn(), aggregate: vi.fn() },
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockUserId }));
vi.mock("@/lib/db", () => ({ default: { watchStatus, episodeWatch, rating, favorite } }));

import { getStatsRows, getStatsYearRange } from "@/lib/actions/stats";

const range2026 = { gte: new Date("2026-01-01T00:00:00Z"), lt: new Date("2027-01-01T00:00:00Z") };

beforeEach(() => {
  vi.resetAllMocks();
  mockUserId.mockResolvedValue("u1");
  watchStatus.findMany.mockResolvedValue([]);
  episodeWatch.findMany.mockResolvedValue([]);
  rating.findMany.mockResolvedValue([]);
  favorite.count.mockResolvedValue(0);
});

describe("getStatsRows", () => {
  it("returns empty rows signed out without querying", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await getStatsRows(2026)).toEqual({ watched: [], episodes: [], ratings: [], topRated: [], favorites: 0 });
    expect(watchStatus.findMany).not.toHaveBeenCalled();
    expect(favorite.count).not.toHaveBeenCalled();
  });

  it("reads each table narrowly for the user and the UTC year", async () => {
    const watched = [{ mediaType: "movie", tmdbId: 1, updatedAt: new Date("2026-02-01") }];
    const top = [{ mediaType: "tv", tmdbId: 7, title: "T", posterPath: null, value: 10 }];
    watchStatus.findMany.mockResolvedValue(watched);
    rating.findMany.mockImplementation(async (args: { take?: number }) => (args.take ? top : [{ value: 8 }, { value: 10 }]));
    favorite.count.mockResolvedValue(3);
    expect(await getStatsRows(2026)).toEqual({ watched, episodes: [], ratings: [8, 10], topRated: top, favorites: 3 });
    expect(watchStatus.findMany).toHaveBeenCalledWith({
      where: { userId: "u1", status: "WATCHED", updatedAt: range2026 },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: { mediaType: true, tmdbId: true, updatedAt: true },
    });
    expect(episodeWatch.findMany).toHaveBeenCalledWith({
      where: { userId: "u1", watchedAt: range2026 },
      select: { showId: true, seasonNumber: true, episodeNumber: true, watchedAt: true },
    });
    // Every rating's value for the histogram; title and poster only for the six newest 9s and 10s.
    expect(rating.findMany).toHaveBeenCalledTimes(2);
    expect(rating.findMany).toHaveBeenCalledWith({ where: { userId: "u1", updatedAt: range2026 }, select: { value: true } });
    expect(rating.findMany).toHaveBeenCalledWith({
      where: { userId: "u1", updatedAt: range2026, value: { gte: 9 } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 6,
      select: { mediaType: true, tmdbId: true, title: true, posterPath: true, value: true },
    });
    expect(favorite.count).toHaveBeenCalledWith({ where: { userId: "u1", createdAt: range2026 } });
  });

  it("drops the date filter for all time", async () => {
    await getStatsRows("all");
    expect(watchStatus.findMany.mock.calls[0][0].where).toEqual({ userId: "u1", status: "WATCHED", updatedAt: undefined });
    expect(favorite.count).toHaveBeenCalledWith({ where: { userId: "u1", createdAt: undefined } });
  });

  it.each([1999, 2026.5, "2026", "everything", null])("rejects the year %j before reading anything", async (year) => {
    await expect(getStatsRows(year as never)).rejects.toThrow();
    expect(mockUserId).not.toHaveBeenCalled();
    expect(watchStatus.findMany).not.toHaveBeenCalled();
  });
});

describe("getStatsYearRange", () => {
  const mins = (w: string | null, e: string | null, r: string | null, f: string | null) => {
    const d = (s: string | null) => (s ? new Date(s) : null);
    watchStatus.aggregate.mockResolvedValue({ _min: { updatedAt: d(w) } });
    episodeWatch.aggregate.mockResolvedValue({ _min: { watchedAt: d(e) } });
    rating.aggregate.mockResolvedValue({ _min: { updatedAt: d(r) } });
    favorite.aggregate.mockResolvedValue({ _min: { createdAt: d(f) } });
  };

  it("is null signed out without querying", async () => {
    mockUserId.mockResolvedValue(null);
    expect(await getStatsYearRange()).toEqual({ oldest: null });
    expect(watchStatus.aggregate).not.toHaveBeenCalled();
  });

  it("takes the oldest UTC year across watched titles, episodes, ratings and favorites", async () => {
    mins("2025-03-01T00:00:00Z", "2024-12-31T23:30:00-05:00", null, "2026-01-01T00:00:00Z");
    expect(await getStatsYearRange()).toEqual({ oldest: 2025 });
    expect(watchStatus.aggregate).toHaveBeenCalledWith({ where: { userId: "u1", status: "WATCHED" }, _min: { updatedAt: true } });
    expect(episodeWatch.aggregate).toHaveBeenCalledWith({ where: { userId: "u1" }, _min: { watchedAt: true } });
    expect(rating.aggregate).toHaveBeenCalledWith({ where: { userId: "u1" }, _min: { updatedAt: true } });
    expect(favorite.aggregate).toHaveBeenCalledWith({ where: { userId: "u1" }, _min: { createdAt: true } });
  });

  it("is null for an empty library", async () => {
    mins(null, null, null, null);
    expect(await getStatsYearRange()).toEqual({ oldest: null });
  });
});
