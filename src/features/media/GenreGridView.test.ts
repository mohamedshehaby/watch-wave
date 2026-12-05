import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentUser, discoverMovies, discoverTvShows } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  discoverMovies: vi.fn(),
  discoverTvShows: vi.fn(),
}));

vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser }));
vi.mock("@/lib/tmdb/discover", () => ({ discoverMovies, discoverTvShows }));
vi.mock("@/lib/tmdb/genres", () => ({ getMovieGenres: vi.fn(), getTvGenres: vi.fn() }));

import { fetchGenrePage } from "@/features/media/GenreGridView";

beforeEach(() => {
  vi.resetAllMocks();
  discoverMovies.mockResolvedValue({ items: [], page: 1, totalPages: 0, totalResults: 0 });
  discoverTvShows.mockResolvedValue({ items: [], page: 1, totalPages: 0, totalResults: 0 });
});

describe("fetchGenrePage", () => {
  it("without the flag reads no user and sends no watch params", async () => {
    await fetchGenrePage("movie", 28, { page: 2, sort: "newest" });
    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(discoverMovies).toHaveBeenCalledWith({ genreId: 28, page: 2, sort: "newest", watch: undefined });
  });

  it("with services=mine sends the viewer's country and services", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1", watchRegion: "GB", watchProviderIds: [8, 337] });
    await fetchGenrePage("tv", 18, { page: 1, services: "mine" });
    expect(discoverTvShows).toHaveBeenCalledWith({
      genreId: 18,
      page: 1,
      services: "mine",
      watch: { region: "GB", providerIds: [8, 337] },
    });
  });

  it.each([
    ["signed out", null],
    ["no country", { id: "u1", watchRegion: null, watchProviderIds: [8] }],
    ["no services", { id: "u1", watchRegion: "GB", watchProviderIds: [] }],
  ])("with services=mine but %s, it is the plain page", async (_label, user) => {
    getCurrentUser.mockResolvedValue(user);
    await fetchGenrePage("movie", 28, { page: 1, services: "mine" });
    expect(discoverMovies).toHaveBeenCalledWith({ genreId: 28, page: 1, services: "mine", watch: undefined });
  });

  it("lets a failed preferences read reach the route's error.tsx", async () => {
    getCurrentUser.mockRejectedValue(new Error("db down"));
    await expect(fetchGenrePage("movie", 28, { page: 1, services: "mine" })).rejects.toThrow("db down");
    expect(discoverMovies).not.toHaveBeenCalled();
  });
});
