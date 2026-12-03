import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetServerSession,
  mockFindUniqueUser,
  mockFindUniqueFavorite,
  mockCreateFavorite,
  mockDeleteFavorite,
  mockFindManyFavorite,
} = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockFindUniqueUser: vi.fn(),
  mockFindUniqueFavorite: vi.fn(),
  mockCreateFavorite: vi.fn(),
  mockDeleteFavorite: vi.fn(),
  mockFindManyFavorite: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mockGetServerSession }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({
  default: {
    user: { findUnique: mockFindUniqueUser },
    favorite: {
      findUnique: mockFindUniqueFavorite,
      create: mockCreateFavorite,
      delete: mockDeleteFavorite,
      findMany: mockFindManyFavorite,
    },
  },
}));

import { getFavoriteKeys, getFavorites, toggleFavorite } from "@/lib/actions/favorites";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("toggleFavorite", () => {
  it("returns { error: unauthenticated } when there is no session, without touching the db", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const result = await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: null });
    expect(result).toEqual({ error: "unauthenticated" });
    expect(mockFindUniqueFavorite).not.toHaveBeenCalled();
  });

  it("creates a favorite and returns isFavorite: true when none exists", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    const result = await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" });
    expect(result).toEqual({ isFavorite: true });
    expect(mockCreateFavorite).toHaveBeenCalledWith({
      data: { userId: "user1", mediaType: "movie", tmdbId: 969681, title: "T", posterPath: "/p.jpg" },
    });
    expect(mockDeleteFavorite).not.toHaveBeenCalled();
  });

  it("deletes an existing favorite and returns isFavorite: false", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue({ id: "fav1" });
    const result = await toggleFavorite({ mediaType: "tv", tmdbId: 51025, title: "S", posterPath: null });
    expect(result).toEqual({ isFavorite: false });
    expect(mockDeleteFavorite).toHaveBeenCalledWith({ where: { id: "fav1" } });
    expect(mockCreateFavorite).not.toHaveBeenCalled();
  });

  it("looks the existing row up by the userId/mediaType/tmdbId composite key", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: null });
    expect(mockFindUniqueFavorite).toHaveBeenCalledWith({
      where: { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 969681 } },
    });
  });

  it("rejects an invalid tmdbId", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    await expect(
      toggleFavorite({ mediaType: "movie", tmdbId: -1, title: "T", posterPath: null }),
    ).rejects.toThrow();
  });

  it.each([
    ["a 301-character title", { title: "x".repeat(301) }],
    ["a non-TMDB poster URL", { posterPath: "https://example.com/a.jpg" }],
    ["a path with a slash inside", { posterPath: "/a/b.jpg" }],
  ])("rejects %s, even signed out, without touching the db", async (_name, bad) => {
    mockGetServerSession.mockResolvedValue(null);
    await expect(toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "T", posterPath: "/p.jpg", ...bad })).rejects.toThrow();
    expect(mockFindUniqueFavorite).not.toHaveBeenCalled();
    expect(mockCreateFavorite).not.toHaveBeenCalled();
  });

  it("rejects an empty title", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    await expect(
      toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "", posterPath: null }),
    ).rejects.toThrow();
  });
});

describe("getFavorites", () => {
  it("returns [] when signed out, without touching the db", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await getFavorites()).toEqual([]);
    expect(mockFindManyFavorite).not.toHaveBeenCalled();
  });

  it("returns the user's favorites newest first", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    const rows = [{ id: "1", mediaType: "movie", tmdbId: 969681 }];
    mockFindManyFavorite.mockResolvedValue(rows);
    expect(await getFavorites()).toBe(rows);
    expect(mockFindManyFavorite).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: { createdAt: "desc" },
    });
  });
});

describe("getFavoriteKeys", () => {
  it("returns [] when signed out", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await getFavoriteKeys()).toEqual([]);
  });

  it("maps rows to mediaType:tmdbId strings", async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindManyFavorite.mockResolvedValue([
      { mediaType: "movie", tmdbId: 969681 },
      { mediaType: "tv", tmdbId: 51025 },
    ]);
    expect(await getFavoriteKeys()).toEqual(["movie:969681", "tv:51025"]);
  });
});
