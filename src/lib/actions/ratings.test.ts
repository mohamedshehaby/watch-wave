import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, mockUpsert, mockDeleteMany, mockFindUnique, mockFindMany, mockCount } = vi.hoisted(
  () => ({
    mockCurrentUserId: vi.fn(),
    mockUpsert: vi.fn(),
    mockDeleteMany: vi.fn(),
    mockFindUnique: vi.fn(),
    mockFindMany: vi.fn(),
    mockCount: vi.fn(),
  }),
);

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({
  default: {
    rating: {
      upsert: mockUpsert,
      deleteMany: mockDeleteMany,
      findUnique: mockFindUnique,
      findMany: mockFindMany,
      count: mockCount,
    },
  },
}));

import { getRating, getRatingMap, getRatingSeeds, getRatingsPage, setRating } from "@/lib/actions/ratings";

const media = { mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" } as const;
const key = { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 969681 } };

beforeEach(() => {
  mockCurrentUserId.mockResolvedValue("user1");
});

describe("setRating", () => {
  it("returns { error: 'unauthenticated' } with no session, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(setRating({ ...media, value: 8 })).resolves.toEqual({ error: "unauthenticated" });
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(mockDeleteMany).not.toHaveBeenCalled();
  });

  it("upserts on the composite key and returns the value", async () => {
    await expect(setRating({ ...media, value: 8 })).resolves.toEqual({ value: 8 });
    expect(mockUpsert).toHaveBeenCalledWith({
      where: key,
      create: {
        userId: "user1",
        mediaType: "movie",
        tmdbId: 969681,
        title: "T",
        posterPath: "/p.jpg",
        value: 8,
      },
      update: { value: 8, title: "T", posterPath: "/p.jpg" },
    });
  });

  it("deletes the row when value is null and returns { value: null }", async () => {
    await expect(setRating({ ...media, value: null })).resolves.toEqual({ value: null });
    expect(mockDeleteMany).toHaveBeenCalledWith({
      where: { userId: "user1", mediaType: "movie", tmdbId: 969681 },
    });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it.each([0, 11, -3, 7.5, Number.NaN, "8"])("rejects value %s before reading the session", async (v) => {
    await expect(setRating({ ...media, value: v as number })).rejects.toThrow();
    expect(mockCurrentUserId).not.toHaveBeenCalled();
  });

  it.each([1, 10])("accepts the boundary value %i", async (v) => {
    await expect(setRating({ ...media, value: v })).resolves.toEqual({ value: v });
  });

  it("stores a 301-character title sliced to 300 and still writes", async () => {
    await setRating({ ...media, title: "x".repeat(301), value: 5 });
    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ title: "x".repeat(300) }),
      update: expect.objectContaining({ title: "x".repeat(300) }),
    }));
  });

  it.each([
    ["a non-TMDB poster URL", "https://example.com/a.jpg"],
    ["a path with a slash inside", "/a/b.jpg"],
  ])("stores %s as a null poster and still writes", async (_name, posterPath) => {
    await setRating({ ...media, posterPath, value: 5 });
    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ posterPath: null }),
      update: expect.objectContaining({ posterPath: null }),
    }));
  });

  it("removes a rating whose title and poster path are out of bounds", async () => {
    await expect(setRating({ ...media, title: "x".repeat(301), posterPath: "/a/b.jpg", value: null })).resolves.toEqual({ value: null });
    expect(mockDeleteMany).toHaveBeenCalled();
  });

  it("rejects an invalid tmdbId, an empty title and an unknown mediaType", async () => {
    await expect(setRating({ ...media, tmdbId: 0, value: 5 })).rejects.toThrow();
    await expect(setRating({ ...media, title: "", value: 5 })).rejects.toThrow();
    await expect(setRating({ ...media, mediaType: "person" as "movie", value: 5 })).rejects.toThrow();
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});

describe("getRating", () => {
  it("returns null when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(getRating("movie", 969681)).resolves.toBeNull();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("returns the stored value", async () => {
    mockFindUnique.mockResolvedValue({ value: 7 });
    await expect(getRating("movie", 969681)).resolves.toBe(7);
    expect(mockFindUnique).toHaveBeenCalledWith({ where: key, select: { value: true } });
  });

  it("returns null when there is no row", async () => {
    mockFindUnique.mockResolvedValue(null);
    await expect(getRating("movie", 969681)).resolves.toBeNull();
  });

  it.each([
    ["person", 1],
    ["movie", "1"],
    ["movie", 0],
    ["movie", 1.5],
    ["movie", 2147483648],
    [{ not: "x" }, 1],
    ["movie", { gt: 0 }],
  ])("refuses (%j, %j) before the session and the database", async (mediaType, tmdbId) => {
    mockFindUnique.mockClear();
    mockCurrentUserId.mockClear();
    await expect(getRating(mediaType as never, tmdbId as never)).rejects.toThrow();
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});

describe("getRatingsPage", () => {
  it("returns { items: [], total: 0, pageSize: 20 } when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(getRatingsPage(1)).resolves.toEqual({ items: [], total: 0, pageSize: 20 });
    expect(mockFindMany).not.toHaveBeenCalled();
    expect(mockCount).not.toHaveBeenCalled();
  });

  it("returns one page of the user's ratings, newest first, with the user's total", async () => {
    const rows = [{ value: 8 }];
    mockFindMany.mockResolvedValue(rows);
    mockCount.mockResolvedValue(45);
    await expect(getRatingsPage(2)).resolves.toEqual({ items: rows, total: 45, pageSize: 20 });
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: 20,
      take: 20,
    });
    expect(mockCount).toHaveBeenCalledWith({ where: { userId: "user1" } });
  });

  it("falls back to page 1 for a non-positive or fractional page", async () => {
    mockFindMany.mockResolvedValue([]);
    mockCount.mockResolvedValue(0);
    for (const page of [0, -3, 1.5, Number.NaN]) {
      await getRatingsPage(page);
      expect(mockFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 0, take: 20 }));
    }
  });
});

describe("getRatingMap", () => {
  it("returns {} when signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(getRatingMap()).resolves.toEqual({});
  });

  it("maps rows to mediaType:tmdbId -> value", async () => {
    mockFindMany.mockResolvedValue([
      { mediaType: "movie", tmdbId: 969681, value: 8 },
      { mediaType: "tv", tmdbId: 51025, value: 3 },
    ]);
    await expect(getRatingMap()).resolves.toEqual({ "movie:969681": 8, "tv:51025": 3 });
  });

  it("selects only the three columns the map needs", async () => {
    mockFindMany.mockResolvedValue([]);
    await getRatingMap();
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: "user1" },
      select: { mediaType: true, tmdbId: true, value: true },
    });
  });
});

describe("getRatingSeeds", () => {
  it("returns [] when signed out, without touching the db", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    await expect(getRatingSeeds(2)).resolves.toEqual([]);
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it("asks for only the newest N ratings of at least 8, with the seed columns", async () => {
    mockFindMany.mockResolvedValue([]);
    await getRatingSeeds(2);
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: "user1", value: { gte: 8 } },
      orderBy: { updatedAt: "desc" },
      take: 2,
      select: { mediaType: true, tmdbId: true, title: true, value: true },
    });
  });
});

describe("getRatingSeeds(take) from a client", () => {
  it.each([-1, 0, 1.5, "2", null, 2147483648])("refuses %j before the database", async (take) => {
    mockFindMany.mockClear();
    await expect(getRatingSeeds(take as never)).rejects.toThrow();
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it("passes a valid take through", async () => {
    mockFindMany.mockResolvedValue([]);
    await getRatingSeeds(2);
    expect(mockFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ take: 2 }));
  });
});
