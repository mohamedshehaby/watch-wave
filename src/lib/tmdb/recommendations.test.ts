import { afterEach, describe, expect, it, vi } from "vitest";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import movieRecs from "./__fixtures__/movie-recommendations-969681.json";
import tvRecs from "./__fixtures__/tv-recommendations-51025.json";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/recommendations";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "@/lib/tmdb/types.raw";

const rawMovies = movieRecs as RawPaginated<RawMovieSummary>;
const rawTv = tvRecs as RawPaginated<RawTvSummary>;

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("getMovieRecommendations", () => {
  it("fetches /movie/{id}/recommendations and maps a Paginated<MovieSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await getMovieRecommendations(969681);
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/movie/969681/recommendations"))).toBe(true);
    expect(calls.some((u) => u.includes("page=1"))).toBe(true);
    expect(page.items).toHaveLength(rawMovies.results.length);
    expect(page.totalPages).toBe(rawMovies.total_pages);
    if (page.items.length > 0) expect(page.items[0].mediaType).toBe("movie");
  });

  it("forwards an explicit page number", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await getMovieRecommendations("969681", 4);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("page=4"))).toBe(true);
  });
});

describe("getTvRecommendations", () => {
  it("fetches /tv/{id}/recommendations and maps a Paginated<TvShowSummary>", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await getTvRecommendations(51025);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/tv/51025/recommendations"))).toBe(
      true,
    );
    expect(page.items).toHaveLength(rawTv.results.length);
    if (page.items.length > 0) expect(page.items[0].mediaType).toBe("tv");
  });
});
