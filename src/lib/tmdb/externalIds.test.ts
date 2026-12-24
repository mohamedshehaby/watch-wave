import { afterEach, describe, expect, it, vi } from "vitest";
import movieIdsFixture from "./__fixtures__/movie-external-ids-969681.json";
import tvIdsFixture from "./__fixtures__/tv-external-ids-51025.json";
import personIdsFixture from "./__fixtures__/person-external-ids-287.json";
import findMovieFixture from "./__fixtures__/find-tt0113277.json";
import findTvFixture from "./__fixtures__/find-tt0306414.json";
import findEpisodeFixture from "./__fixtures__/find-tt0749451.json";
import {
  findByImdbId, findByTmdbId, getMovieExternalIds, getPersonExternalIds, getTvExternalIds, mapExternalLinks,
} from "@/lib/tmdb/externalIds";
import type { RawExternalIds } from "@/lib/tmdb/types.raw";

const rawMovie = movieIdsFixture as RawExternalIds;
const rawTv = tvIdsFixture as RawExternalIds;
const rawPerson = personIdsFixture as RawExternalIds;

afterEach(() => vi.unstubAllGlobals());

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapExternalLinks", () => {
  it("builds full URLs for every service the title has", () => {
    const links = mapExternalLinks({
      id: 1, imdb_id: "tt22084616", facebook_id: "SpiderManMovie",
      instagram_id: "spidermanmovie", twitter_id: "SpiderManMovie",
    });
    expect(links).toEqual({
      imdb: "https://www.imdb.com/title/tt22084616",
      facebook: "https://www.facebook.com/SpiderManMovie",
      instagram: "https://www.instagram.com/spidermanmovie",
      twitter: "https://x.com/SpiderManMovie",
      homepage: null,
    });
  });

  it("routes an nm-prefixed imdb id to /name/ instead of /title/", () => {
    expect(mapExternalLinks({ id: 287, imdb_id: "nm0000093" }).imdb).toBe(
      "https://www.imdb.com/name/nm0000093",
    );
  });

  it("treats null, undefined and empty-string ids alike as absent", () => {
    expect(
      mapExternalLinks({ id: 1, imdb_id: null, facebook_id: "", instagram_id: "   ", twitter_id: undefined }),
    ).toEqual({ imdb: null, facebook: null, instagram: null, twitter: null, homepage: null });
  });

  it("passes a homepage through, and drops an empty one", () => {
    expect(mapExternalLinks({ id: 1 }, "https://example.com").homepage).toBe("https://example.com");
    expect(mapExternalLinks({ id: 1 }, "").homepage).toBeNull();
    expect(mapExternalLinks({ id: 1 }, null).homepage).toBeNull();
  });

  it("keeps a homepage only when it is an absolute http(s) URL", () => {
    expect(mapExternalLinks({ id: 1 }, " http://example.com/a ").homepage).toBe("http://example.com/a");
    for (const bad of ["javascript:alert(1)", "data:text/html,<p>x", "ftp://example.com", "mailto:a@b.c", "//example.com", "example.com", "/path"]) {
      expect(mapExternalLinks({ id: 1 }, bad).homepage, bad).toBeNull();
    }
  });

  it("maps the recorded movie, series and person fixtures", () => {
    expect(mapExternalLinks(rawMovie).imdb).toBe(`https://www.imdb.com/title/${rawMovie.imdb_id}`);
    expect(mapExternalLinks(rawTv).imdb).toBe(`https://www.imdb.com/title/${rawTv.imdb_id}`);
    expect(mapExternalLinks(rawTv).facebook).toBeNull();
    expect(mapExternalLinks(rawPerson).imdb).toBe(`https://www.imdb.com/name/${rawPerson.imdb_id}`);
    expect(mapExternalLinks(rawPerson).twitter).toBeNull();
  });
});

describe("the getters", () => {
  it("fetch the movie endpoint and merge the homepage argument in", async () => {
    const fetchMock = stubJson(rawMovie);
    const links = await getMovieExternalIds(969681, "https://www.example-movie.com");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/external_ids");
    expect(links.homepage).toBe("https://www.example-movie.com");
    expect(links.imdb).toBe(`https://www.imdb.com/title/${rawMovie.imdb_id}`);
  });

  it("fetch the tv endpoint", async () => {
    const fetchMock = stubJson(rawTv);
    await getTvExternalIds(51025);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/external_ids");
  });

  it("fetch the person endpoint and never take a homepage (TMDB people have none)", async () => {
    const fetchMock = stubJson(rawPerson);
    const links = await getPersonExternalIds(287);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/person/287/external_ids");
    expect(links.homepage).toBeNull();
  });
});

describe("findByImdbId", () => {
  it("asks /find for the IMDb id and maps a movie", async () => {
    const fetchMock = stubJson(findMovieFixture);
    expect(await findByImdbId("tt0113277")).toEqual({
      movies: [{
        mediaType: "movie", tmdbId: 949, title: "Heat", originalTitle: "Heat",
        posterPath: findMovieFixture.movie_results[0].poster_path, year: 1995,
        voteCount: findMovieFixture.movie_results[0].vote_count,
      }],
      tv: [],
      episode: false,
    });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe("/3/find/tt0113277");
    expect(url.searchParams.get("external_source")).toBe("imdb_id");
  });

  it("maps a series from tv_results, using name and first_air_date", async () => {
    stubJson(findTvFixture);
    const found = await findByImdbId("tt0306414");
    expect(found.movies).toEqual([]);
    expect(found.tv).toEqual([{
      mediaType: "tv", tmdbId: 1438, title: "The Wire", originalTitle: "The Wire",
      posterPath: findTvFixture.tv_results[0].poster_path, year: 2002,
      voteCount: findTvFixture.tv_results[0].vote_count,
    }]);
    expect(found.episode).toBe(false);
  });

  it("flags an id that is only an episode", async () => {
    stubJson(findEpisodeFixture);
    expect(await findByImdbId("tt0749451")).toEqual({ movies: [], tv: [], episode: true });
  });

  it("tolerates missing arrays, titles and dates", async () => {
    stubJson({ movie_results: [{ id: 5 }] });
    expect(await findByImdbId("tt0000005")).toEqual({
      movies: [{ mediaType: "movie", tmdbId: 5, title: "", originalTitle: "", posterPath: null, year: null, voteCount: 0 }],
      tv: [],
      episode: false,
    });
  });

  it.each(["nm0000093", "tt", "tt12345678901", "tt0113277/../x", "../tt0113277"])(
    "refuses %j before it reaches the URL path",
    async (id) => {
      const fetchMock = stubJson(findMovieFixture);
      await expect(findByImdbId(id)).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

describe("findByTmdbId", () => {
  it("reads the movie under the id and maps what the import stores", async () => {
    const fetchMock = stubJson({ id: 949, title: "Heat", original_title: "Heat", poster_path: "/heat.jpg", release_date: "1995-12-15", vote_count: 8971 });
    expect(await findByTmdbId("movie", 949)).toEqual({
      mediaType: "movie", tmdbId: 949, title: "Heat", originalTitle: "Heat", posterPath: "/heat.jpg", year: 1995, voteCount: 8971,
    });
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toBe("/3/movie/949");
  });

  it("reads a series from /tv, using name and first_air_date", async () => {
    const fetchMock = stubJson({ id: 1438, name: "The Wire", original_name: "The Wire", poster_path: null, first_air_date: "2002-06-02", vote_count: 2941 });
    expect(await findByTmdbId("tv", 1438)).toEqual({
      mediaType: "tv", tmdbId: 1438, title: "The Wire", originalTitle: "The Wire", posterPath: null, year: 2002, voteCount: 2941,
    });
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toBe("/3/tv/1438");
  });

  it("throws TMDB's 404 for an id it does not have", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
    await expect(findByTmdbId("movie", 999999999)).rejects.toMatchObject({ name: "TmdbError", status: 404 });
  });

  it.each([0, -1, 1.5, Number.NaN, "949/../x" as unknown as number])("refuses %j before it reaches the URL path", async (id) => {
    const fetchMock = stubJson({});
    await expect(findByTmdbId("movie", id)).rejects.toThrow("Not a TMDB id");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
