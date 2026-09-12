import { afterEach, describe, expect, it, vi } from "vitest";
import discoverMovie28 from "./__fixtures__/discover-movie-28.json";
import discoverTv18 from "./__fixtures__/discover-tv-18.json";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "@/lib/tmdb/types.raw";

const rawMovies = discoverMovie28 as RawPaginated<RawMovieSummary>;
const rawTv = discoverTv18 as RawPaginated<RawTvSummary>;

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("discoverMovies", () => {
  it("fetches /discover/movie with the genre, sort and adult filters and maps a Paginated<MovieSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await discoverMovies({ genreId: 28 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/movie") && u.includes("with_genres=28"))).toBe(true);
    expect(calls.some((u) => u.includes("sort_by=popularity.desc"))).toBe(true);
    expect(calls.some((u) => u.includes("include_adult=false"))).toBe(true);
    expect(calls.some((u) => u.includes("page=1"))).toBe(true);
    expect(page.items).toHaveLength(rawMovies.results.length);
    expect(page.items[0].mediaType).toBe("movie");
    expect(page.totalPages).toBe(rawMovies.total_pages);
    expect(page.totalResults).toBe(rawMovies.total_results);
  });

  it("forwards an explicit page number", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ genreId: 28, page: 3 });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("page=3"))).toBe(true);
  });
});

describe("discoverTvShows", () => {
  it("fetches /discover/tv with the genre, sort and adult filters and maps a Paginated<TvShowSummary>", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await discoverTvShows({ genreId: 18 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/tv") && u.includes("with_genres=18"))).toBe(true);
    expect(page.items).toHaveLength(rawTv.results.length);
    expect(page.items[0].mediaType).toBe("tv");
    expect(page.totalPages).toBe(rawTv.total_pages);
  });
});
