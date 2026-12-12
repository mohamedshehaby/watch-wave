import { afterEach, describe, expect, it, vi } from "vitest";
import discoverMovie28 from "./__fixtures__/discover-movie-28.json";
import discoverTv18 from "./__fixtures__/discover-tv-18.json";
import discoverTv18Filtered from "./__fixtures__/discover-tv-18-filtered.json";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import { discoverMovies, discoverParams, discoverTvShows } from "@/lib/tmdb/discover";
import type { RawMovieSummary, RawPaginated, RawTvSummary } from "@/lib/tmdb/types.raw";

const rawMovies = discoverMovie28 as RawPaginated<RawMovieSummary>;
const rawTv = discoverTv18 as RawPaginated<RawTvSummary>;
const rawTvFiltered = discoverTv18Filtered as RawPaginated<RawTvSummary>;
const TODAY = new Date().toISOString().slice(0, 10);

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("discoverParams", () => {
  it("defaults to popularity with no adult titles and page 1", () => {
    expect(discoverParams({}, "movie")).toEqual({
      include_adult: "false",
      page: 1,
      sort_by: "popularity.desc",
    });
  });

  it("maps sort=rating to vote_average.desc with a 200 vote floor", () => {
    expect(discoverParams({ sort: "rating" }, "movie")).toMatchObject({
      sort_by: "vote_average.desc",
      "vote_count.gte": 200,
    });
  });

  it("maps sort=newest to the per-media date field, capped at today", () => {
    expect(discoverParams({ sort: "newest" }, "movie")).toMatchObject({
      sort_by: "primary_release_date.desc",
      "primary_release_date.lte": TODAY,
    });
    expect(discoverParams({ sort: "newest" }, "tv")).toMatchObject({
      sort_by: "first_air_date.desc",
      "first_air_date.lte": TODAY,
    });
  });

  it("maps year to the per-media year field", () => {
    expect(discoverParams({ year: 1999 }, "movie")).toMatchObject({ primary_release_year: 1999 });
    expect(discoverParams({ year: 1999 }, "tv")).toMatchObject({ first_air_date_year: 1999 });
  });

  it("maps minRating to vote_average.gte plus a 100 vote floor", () => {
    expect(discoverParams({ minRating: 7 }, "movie")).toMatchObject({
      "vote_average.gte": 7,
      "vote_count.gte": 100,
    });
  });

  it("keeps the larger vote floor when sort=rating and minRating are combined", () => {
    expect(discoverParams({ sort: "rating", minRating: 7 }, "movie")["vote_count.gte"]).toBe(200);
  });

  it("maps language to with_original_language", () => {
    expect(discoverParams({ language: "ja" }, "movie")).toMatchObject({
      with_original_language: "ja",
    });
  });

  it("maps status to with_status for tv only", () => {
    expect(discoverParams({ status: "returning" }, "tv")).toMatchObject({ with_status: 0 });
    expect(discoverParams({ status: "ended" }, "tv")).toMatchObject({ with_status: 3 });
    expect(discoverParams({ status: "ended" }, "movie").with_status).toBeUndefined();
  });
});

describe("discoverParams with the viewer's services", () => {
  const watch = { region: "GB", providerIds: [337, 8, 9] };

  it("adds exactly the region, the sorted |-joined ids and the subscription/free/ads offers", () => {
    const plain = discoverParams({}, "movie");
    expect(discoverParams({}, "movie", watch)).toEqual({
      ...plain,
      watch_region: "GB",
      with_watch_providers: "8|9|337",
      with_watch_monetization_types: "flatrate|free|ads",
    });
  });

  it("leaves today's output alone without watch, even when the query says services=mine", () => {
    expect(discoverParams({ services: "mine" }, "tv")).toEqual(discoverParams({}, "tv"));
    expect(discoverParams({ services: "mine" }, "tv")).not.toHaveProperty("watch_region");
  });

  it("combines with sort=rating and minRating", () => {
    expect(discoverParams({ sort: "rating", minRating: 7 }, "tv", watch)).toMatchObject({
      sort_by: "vote_average.desc",
      "vote_count.gte": 200,
      "vote_average.gte": 7,
      watch_region: "GB",
      with_watch_providers: "8|9|337",
      with_watch_monetization_types: "flatrate|free|ads",
    });
  });
});

describe("discoverMovies", () => {
  it("fetches /discover/movie with the genre, sort and adult filters and maps a Paginated<MovieSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await discoverMovies({ genreId: 28 });
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/discover/movie") && u.includes("with_genres=28"))).toBe(
      true,
    );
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

  it("sends the resolved watch params, never the services flag itself", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ genreId: 28, services: "mine", watch: { region: "SE", providerIds: [300, 76] } });
    const url = decodeURIComponent(
      fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/movie"))!,
    );
    expect(url).toContain("watch_region=SE");
    expect(url).toContain("with_watch_providers=76|300");
    expect(url).toContain("with_watch_monetization_types=flatrate|free|ads");
    expect(url).not.toContain("services=");
  });

  it("joins several genres with | (any of them) for both media types", async () => {
    const movies = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ genreId: [18, 28] });
    expect(
      decodeURIComponent(movies.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/movie"))!),
    ).toContain("with_genres=18|28");
    const tv = stubSequence([genresTv, rawTv]);
    await discoverTvShows({ genreId: [35] });
    expect(tv.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/tv"))).toContain("with_genres=35");
  });

  it("sends with_keywords when a keywordId is given and omits with_genres", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    await discoverMovies({ keywordId: 9715 });
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/movie"))!;
    expect(url).toContain("with_keywords=9715");
    expect(url).not.toContain("with_genres");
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

  it("sends every filter together, as recorded in the filtered fixture", async () => {
    const fetchMock = stubSequence([genresTv, rawTvFiltered]);
    const page = await discoverTvShows({
      genreId: 18,
      sort: "rating",
      minRating: 7,
      language: "en",
      status: "ended",
    });
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/tv"))!;
    for (const part of [
      "with_genres=18",
      "sort_by=vote_average.desc",
      "vote_count.gte=200",
      "vote_average.gte=7",
      "with_original_language=en",
      "with_status=3",
    ]) {
      expect(decodeURIComponent(url)).toContain(part);
    }
    expect(page.items).toHaveLength(rawTvFiltered.results.length);
  });

  it("sends with_network when a networkId is given", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    await discoverTvShows({ networkId: 213 });
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/discover/tv"))!;
    expect(url).toContain("with_networks=213");
  });
});
