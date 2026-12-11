import { afterEach, describe, expect, it, vi } from "vitest";
import searchFixture from "./__fixtures__/search-multi-matrix-1.json";
import movieGenresFixture from "./__fixtures__/genres-movie.json";
import tvGenresFixture from "./__fixtures__/genres-tv.json";
import crashFixture from "./__fixtures__/search-movie-crash.json";
import crash2004Fixture from "./__fixtures__/search-movie-crash-2004.json";
import duneFixture from "./__fixtures__/search-movie-dune.json";
import { pickMovieMatch } from "@/lib/libraryImport";
import { genreNames } from "@/lib/tmdb/genres";
import {
  KIND_ORDER,
  countByKind,
  firstNonEmptyKind,
  mapSearchHit,
  searchMovies,
  searchMulti,
} from "@/lib/tmdb/search";
import type { RawKnownFor, RawPaginated, RawSearchMultiResult } from "@/lib/tmdb/types.raw";
import type { SearchHit } from "@/lib/types";

const rawSearch = searchFixture as unknown as RawPaginated<RawSearchMultiResult>;
const movieMap = new Map<number, string>(movieGenresFixture.genres.map((g) => [g.id, g.name]));
const tvMap = new Map<number, string>(tvGenresFixture.genres.map((g) => [g.id, g.name]));

const knownFor = (over: Partial<RawKnownFor>): RawKnownFor => ({
  media_type: "movie",
  title: "The Matrix",
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("mapSearchHit", () => {
  it("maps a movie result", () => {
    const raw = rawSearch.results.find((r) => r.media_type === "movie");
    if (!raw) throw new Error("fixture has no movie result to assert against");
    expect(mapSearchHit(raw, movieMap, tvMap)).toEqual({
      kind: "movie",
      mediaType: "movie",
      id: raw.id,
      title: raw.title,
      overview: raw.overview ?? "",
      posterPath: raw.poster_path ?? null,
      backdropPath: raw.backdrop_path ?? null,
      releaseDate: raw.release_date ?? "",
      rating: raw.vote_average ?? 0,
      genres: genreNames(raw.genre_ids ?? [], movieMap),
    });
  });

  it("maps a tv result using name/first_air_date and the tv genre map", () => {
    const raw = rawSearch.results.find((r) => r.media_type === "tv");
    if (!raw) throw new Error("fixture has no tv result to assert against");
    const hit = mapSearchHit(raw, movieMap, tvMap);
    expect(hit).toEqual({
      kind: "tv",
      mediaType: "tv",
      id: raw.id,
      title: raw.name,
      overview: raw.overview ?? "",
      posterPath: raw.poster_path ?? null,
      backdropPath: raw.backdrop_path ?? null,
      releaseDate: raw.first_air_date ?? "",
      rating: raw.vote_average ?? 0,
      genres: genreNames(raw.genre_ids ?? [], tvMap),
    });
  });

  it("maps a person result with a capped, filtered known-for list", () => {
    const raw: RawSearchMultiResult = {
      id: 6384,
      media_type: "person",
      name: "Keanu Reeves",
      profile_path: "/p.jpg",
      known_for_department: "Acting",
      known_for: [
        knownFor({ title: "The Matrix" }),
        knownFor({ media_type: "tv", name: "Constantine", title: undefined }),
        knownFor({ title: "John Wick" }),
        knownFor({ title: "Speed" }),
      ],
    };
    expect(mapSearchHit(raw, movieMap, tvMap)).toEqual({
      kind: "person",
      id: 6384,
      name: "Keanu Reeves",
      profilePath: "/p.jpg",
      knownForDepartment: "Acting",
      knownFor: ["The Matrix", "Constantine", "John Wick"],
    });
  });

  it("drops a result whose media_type is neither movie, tv nor person", () => {
    const raw: RawSearchMultiResult = { id: 1, media_type: "collection" };
    expect(mapSearchHit(raw, movieMap, tvMap)).toBeNull();
  });
});

describe("countByKind / firstNonEmptyKind", () => {
  const movieHit = (id: number): SearchHit => ({
    kind: "movie", mediaType: "movie", id, title: "T", overview: "", posterPath: null,
    backdropPath: null, releaseDate: "", rating: 0, genres: [],
  });
  const tvHit = (id: number): SearchHit => ({
    kind: "tv", mediaType: "tv", id, title: "T", overview: "", posterPath: null,
    backdropPath: null, releaseDate: "", rating: 0, genres: [],
  });
  const personHit = (id: number): SearchHit => ({
    kind: "person", id, name: "P", profilePath: null, knownForDepartment: null, knownFor: [],
  });

  it("counts hits per kind", () => {
    expect(countByKind([movieHit(1), movieHit(2), tvHit(3), personHit(4)])).toEqual({
      movie: 2, tv: 1, person: 1,
    });
  });

  it("returns the first kind in KIND_ORDER with a non-zero count, defaulting to movie", () => {
    expect(KIND_ORDER).toEqual(["movie", "tv", "person"]);
    expect(firstNonEmptyKind({ movie: 0, tv: 3, person: 1 })).toBe("tv");
    expect(firstNonEmptyKind({ movie: 0, tv: 0, person: 0 })).toBe("movie");
  });
});

describe("searchMulti", () => {
  it("fetches both genre maps and /search/multi with include_adult=false, dropping unknown media types", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const body = url.includes("/genre/movie/list") ? movieGenresFixture
        : url.includes("/genre/tv/list") ? tvGenresFixture
        : rawSearch;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await searchMulti("matrix", 1);
    const call = fetchMock.mock.calls.find((c) => String(c[0]).includes("/search/multi"));
    if (!call) throw new Error("searchMulti never called /search/multi");
    const url = String(call[0]);
    expect(url).toContain("query=matrix");
    expect(url).toContain("include_adult=false");

    const known = new Set(["movie", "tv", "person"]);
    expect(result.items).toHaveLength(rawSearch.results.filter((r) => known.has(r.media_type)).length);
    expect(result.page).toBe(rawSearch.page);
    expect(result.totalPages).toBe(rawSearch.total_pages);
    expect(result.totalResults).toBe(rawSearch.total_results);
  });

  it("asks TMDB in the given locale, genre names included (a route handler has no page locale)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ results: [], genres: [], page: 1, total_pages: 0, total_results: 0 }) });
    vi.stubGlobal("fetch", fetchMock);
    await searchMulti("matrix", 1, "ar");
    const languages = fetchMock.mock.calls.map((c) => new URL(String(c[0])).searchParams.get("language"));
    expect(languages).toEqual(["ar-SA", "ar-SA", "ar-SA"]);
  });
});

describe("searchMovies", () => {
  const stub = (body: unknown) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const params = (fetchMock: ReturnType<typeof vi.fn>) => new URL(String(fetchMock.mock.calls[0][0])).searchParams;

  it("asks /search/movie for films released (in any form) in the year, adult titles excluded", async () => {
    const fetchMock = stub(crash2004Fixture);
    await searchMovies("Crash", 2004);
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toBe("/3/search/movie");
    expect(params(fetchMock).get("query")).toBe("Crash");
    expect(params(fetchMock).get("year")).toBe("2004");
    expect(params(fetchMock).get("include_adult")).toBe("false");
    expect(params(fetchMock).has("primary_release_year")).toBe(false);
  });

  it("sends no year when there is none", async () => {
    const fetchMock = stub(crashFixture);
    await searchMovies("Crash");
    expect(params(fetchMock).has("year")).toBe(false);
  });

  it("maps the first page to candidates", async () => {
    stub(duneFixture);
    const [first] = await searchMovies("Dune");
    expect(first).toEqual({
      mediaType: "movie", tmdbId: 438631, title: "Dune", originalTitle: "Dune",
      posterPath: duneFixture.results[0].poster_path, year: 2021, voteCount: duneFixture.results[0].vote_count,
    });
  });

  // The real searches behind the Letterboxd rules: a year search returns every film released that year,
  // festival premieres included, and the match rules pick among them.
  it("matches Paul Haggis's Crash (TIFF 2004, US 2005) for Crash (2004), not the obscure 2004 namesake", async () => {
    stub(crash2004Fixture);
    expect(pickMovieMatch("Crash", await searchMovies("Crash", 2004), 2004)).toMatchObject({
      status: "matched", candidate: { tmdbId: 1640 },
    });
  });

  it("tells the Dune remakes apart by year, and calls a yearless Dune or Crash ambiguous", async () => {
    stub(duneFixture);
    const dune = await searchMovies("Dune");
    expect(pickMovieMatch("Dune", dune, 1984)).toMatchObject({ status: "matched", candidate: { tmdbId: 841 } });
    expect(pickMovieMatch("Dune", dune, 2021)).toMatchObject({ status: "matched", candidate: { tmdbId: 438631 } });
    expect(pickMovieMatch("Dune", dune)).toEqual({ status: "ambiguous" });
    stub(crashFixture);
    expect(pickMovieMatch("Crash", await searchMovies("Crash"))).toEqual({ status: "ambiguous" });
  });

  it("matches Cronenberg's Crash for 1996 from the yearless search (the fallback)", async () => {
    stub(crashFixture);
    expect(pickMovieMatch("Crash", await searchMovies("Crash"), 1996)).toMatchObject({
      status: "matched", candidate: { tmdbId: 884 },
    });
  });
});
