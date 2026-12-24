import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetServerSession,
  mockFindUniqueUser,
  mockFindUniqueFavorite,
  mockCreateFavorite,
  mockDeleteFavorite,
  mockFindManyFavorite,
  mockCountFavorite,
} = vi.hoisted(() => ({
  mockGetServerSession: vi.fn(),
  mockFindUniqueUser: vi.fn(),
  mockFindUniqueFavorite: vi.fn(),
  mockCreateFavorite: vi.fn(),
  mockDeleteFavorite: vi.fn(),
  mockFindManyFavorite: vi.fn(),
  mockCountFavorite: vi.fn(),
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
      count: mockCountFavorite,
    },
  },
}));

import { getFavorites, isFavorite, toggleFavorite } from "@/lib/actions/favorites";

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
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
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
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue({ id: "fav1" });
    const result = await toggleFavorite({ mediaType: "tv", tmdbId: 51025, title: "S", posterPath: null });
    expect(result).toEqual({ isFavorite: false });
    expect(mockDeleteFavorite).toHaveBeenCalledWith({ where: { id: "fav1" } });
    expect(mockCreateFavorite).not.toHaveBeenCalled();
  });

  it("with `want`, a row already in the wanted state is left alone (a click made before the state was known)", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue({ id: "fav1" });
    const title = { mediaType: "tv", tmdbId: 51025, title: "S", posterPath: null } as const;
    expect(await toggleFavorite({ ...title, want: true })).toEqual({ isFavorite: true });
    mockFindUniqueFavorite.mockResolvedValue(null);
    expect(await toggleFavorite({ ...title, want: false })).toEqual({ isFavorite: false });
    expect(mockDeleteFavorite).not.toHaveBeenCalled();
    expect(mockCreateFavorite).not.toHaveBeenCalled();
  });

  it("with `want`, a row in the other state is written as before, and the flag is not stored", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    const title = { mediaType: "tv", tmdbId: 51025, title: "S", posterPath: null } as const;
    expect(await toggleFavorite({ ...title, want: true })).toEqual({ isFavorite: true });
    expect(mockCreateFavorite).toHaveBeenCalledWith({ data: { userId: "user1", ...title } });
    mockFindUniqueFavorite.mockResolvedValue({ id: "fav1" });
    expect(await toggleFavorite({ ...title, want: false })).toEqual({ isFavorite: false });
    expect(mockDeleteFavorite).toHaveBeenCalledWith({ where: { id: "fav1" } });
  });

  it("looks the existing row up by the userId/mediaType/tmdbId composite key", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    await toggleFavorite({ mediaType: "movie", tmdbId: 969681, title: "T", posterPath: null });
    expect(mockFindUniqueFavorite).toHaveBeenCalledWith({
      where: { userId_mediaType_tmdbId: { userId: "user1", mediaType: "movie", tmdbId: 969681 } },
    });
  });

  it("rejects an invalid tmdbId", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    await expect(
      toggleFavorite({ mediaType: "movie", tmdbId: -1, title: "T", posterPath: null }),
    ).rejects.toThrow();
  });

  it("stores a 301-character title sliced to 300 and still writes", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    await expect(toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "x".repeat(301), posterPath: "/p.jpg" })).resolves.toEqual({ isFavorite: true });
    expect(mockCreateFavorite).toHaveBeenCalledWith({ data: expect.objectContaining({ title: "x".repeat(300) }) });
  });

  it.each([
    ["a non-TMDB poster URL", "https://example.com/a.jpg"],
    ["a path with a slash inside", "/a/b.jpg"],
  ])("stores %s as a null poster and still writes", async (_name, posterPath) => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue(null);
    await expect(toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "T", posterPath })).resolves.toEqual({ isFavorite: true });
    expect(mockCreateFavorite).toHaveBeenCalledWith({ data: expect.objectContaining({ posterPath: null }) });
  });

  it("removes a favorite whose title and poster path are out of bounds", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindUniqueFavorite.mockResolvedValue({ id: "fav1" });
    await expect(toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "x".repeat(301), posterPath: "/a/b.jpg" })).resolves.toEqual({ isFavorite: false });
    expect(mockDeleteFavorite).toHaveBeenCalled();
  });

  it("rejects an empty title", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    await expect(
      toggleFavorite({ mediaType: "movie", tmdbId: 1, title: "", posterPath: null }),
    ).rejects.toThrow();
  });

  it("parses before the session check: an empty title throws even signed out", async () => {
    mockGetServerSession.mockResolvedValue(null);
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
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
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

describe("getFavorites(take)", () => {
  it("passes take through so a caller can read only the newest few", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindManyFavorite.mockResolvedValue([]);
    await getFavorites(3);
    expect(mockFindManyFavorite).toHaveBeenCalledWith({
      where: { userId: "user1" },
      orderBy: { createdAt: "desc" },
      take: 3,
    });
  });

  it.each([-1, 0, 1.5, "3", null, { gt: 0 }, 2147483648])("refuses take %j before the session and the database", async (take) => {
    mockFindManyFavorite.mockClear();
    mockGetServerSession.mockClear();
    await expect(getFavorites(take as never)).rejects.toThrow();
    expect(mockGetServerSession).not.toHaveBeenCalled();
    expect(mockFindManyFavorite).not.toHaveBeenCalled();
  });

  it("still reads a large own library: thousands are fine (the home row asks for as many as it has low ratings)", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockFindManyFavorite.mockResolvedValue([]);
    await getFavorites(25_000);
    expect(mockFindManyFavorite).toHaveBeenLastCalledWith(expect.objectContaining({ take: 25_000 }));
  });
});

describe("isFavorite", () => {
  it("is false signed out, without touching the db", async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect(await isFavorite("movie", 969681)).toBe(false);
    expect(mockCountFavorite).not.toHaveBeenCalled();
  });

  it("counts only the signed-in user's row for that title", async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: "user1", email: "a@b.com" } });
    mockFindUniqueUser.mockResolvedValue({ id: "user1" });
    mockCountFavorite.mockResolvedValue(1);
    expect(await isFavorite("tv", 51025)).toBe(true);
    expect(mockCountFavorite).toHaveBeenCalledWith({ where: { userId: "user1", mediaType: "tv", tmdbId: 51025 } });
    mockCountFavorite.mockResolvedValue(0);
    expect(await isFavorite("tv", 51025)).toBe(false);
  });

  it("refuses a malformed title before reading the session", async () => {
    await expect(isFavorite("person" as "tv", 1)).rejects.toThrow();
    await expect(isFavorite("tv", 1.5)).rejects.toThrow();
    expect(mockGetServerSession).not.toHaveBeenCalled();
  });
});
