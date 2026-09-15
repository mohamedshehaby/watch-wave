import { afterEach, describe, expect, it, vi } from "vitest";
import movieIdsFixture from "./__fixtures__/movie-external-ids-969681.json";
import tvIdsFixture from "./__fixtures__/tv-external-ids-51025.json";
import personIdsFixture from "./__fixtures__/person-external-ids-287.json";
import {
  getMovieExternalIds, getPersonExternalIds, getTvExternalIds, mapExternalLinks,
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
