import { afterEach, describe, expect, it, vi } from "vitest";
import popular from "./__fixtures__/movie-popular.json";
import details from "./__fixtures__/movie-details-969681.json";
import detailsWithCollection from "./__fixtures__/movie-details-634649.json";
import genresFixture from "./__fixtures__/genres-movie.json";
import {
  getMovieDetails, getMovies, isMovieListKind, mapMovieDetails, mapMovieSummary, MOVIE_LISTS,
} from "@/lib/tmdb/movies";
import type { RawMovieDetails, RawMovieSummary, RawPaginated } from "@/lib/tmdb/types.raw";

const genreMap = new Map<number, string>(genresFixture.genres.map((g) => [g.id, g.name]));
const rawList = popular as RawPaginated<RawMovieSummary>;
const rawDetails = details as RawMovieDetails;

afterEach(() => vi.unstubAllGlobals());

describe("mapMovieSummary", () => {
  it("maps snake_case fields and resolves at most 3 genre names", () => {
    const raw = rawList.results[0];
    const movie = mapMovieSummary(raw, genreMap);
    expect(movie).toMatchObject({
      mediaType: "movie",
      id: raw.id,
      title: raw.title,
      overview: raw.overview,
      posterPath: raw.poster_path,
      backdropPath: raw.backdrop_path,
      releaseDate: raw.release_date ?? "",
      rating: raw.vote_average,
    });
    expect(movie.genres.length).toBeLessThanOrEqual(3);
    expect(movie.genres.every((g) => typeof g === "string")).toBe(true);
  });

  it("drops unknown genre ids instead of producing undefined", () => {
    const raw = { ...rawList.results[0], genre_ids: [999, 28] };
    expect(mapMovieSummary(raw, genreMap).genres).toEqual([genreMap.get(28)]);
  });
});

describe("mapMovieDetails", () => {
  it("maps details including companies, runtime and genre names", () => {
    const movie = mapMovieDetails(rawDetails);
    expect(movie.mediaType).toBe("movie");
    expect(movie.originalTitle).toBe(rawDetails.original_title);
    expect(movie.genres).toEqual(rawDetails.genres.map((g) => g.name));
    expect(movie.productionCompanies[0]).toEqual({
      id: rawDetails.production_companies[0].id,
      name: rawDetails.production_companies[0].name,
      originCountry: rawDetails.production_companies[0].origin_country,
      logoPath: rawDetails.production_companies[0].logo_path,
    });
    expect(movie.runtime).toBe(rawDetails.runtime);
  });

  it("maps a present belongs_to_collection to a lightweight id/name ref", () => {
    const rawWithCollection = detailsWithCollection as RawMovieDetails;
    expect(rawWithCollection.belongs_to_collection?.id).toBe(531241);
    expect(mapMovieDetails(rawWithCollection).collection).toEqual({
      id: 531241,
      name: rawWithCollection.belongs_to_collection?.name,
    });
  });
});

describe("mapMovieDetails collection edge case", () => {
  it("maps a missing belongs_to_collection to null", () => {
    const raw: RawMovieDetails = { ...rawDetails, belongs_to_collection: null };
    expect(mapMovieDetails(raw).collection).toBeNull();
  });
});

describe("list kinds", () => {
  it("guards list kinds", () => {
    expect(isMovieListKind("popular")).toBe(true);
    expect(isMovieListKind("nope")).toBe(false);
    expect(MOVIE_LISTS.trending).toBe("/trending/movie/day");
  });
});

describe("getters", () => {
  function stubSequence(bodies: unknown[]) {
    const fn = vi.fn();
    for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
    vi.stubGlobal("fetch", fn);
    return fn;
  }

  it("getMovies fetches genres and the list and returns a Paginated page", async () => {
    const fetchMock = stubSequence([genresFixture, rawList]);
    const page = await getMovies("popular", 2);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/movie/popular") && String(c[0]).includes("page=2"))).toBe(true);
    expect(page.items).toHaveLength(rawList.results.length);
    expect(page.totalPages).toBe(rawList.total_pages);
    expect(page.page).toBe(rawList.page);
  });

  it("getMovieDetails maps the details response", async () => {
    stubSequence([rawDetails]);
    expect((await getMovieDetails(969681)).id).toBe(rawDetails.id);
  });
});
