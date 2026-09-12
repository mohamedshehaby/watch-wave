import { afterEach, describe, expect, it, vi } from "vitest";
import movieKeywordsFixture from "./__fixtures__/movie-keywords-969681.json";
import tvKeywordsFixture from "./__fixtures__/tv-keywords-51025.json";
import keywordFixture from "./__fixtures__/keyword-9715.json";
import { getKeyword, getMovieKeywords, getTvKeywords, mapKeyword } from "@/lib/tmdb/keywords";
import type { RawKeyword, RawMovieKeywords, RawTvKeywords } from "@/lib/tmdb/types.raw";

const rawMovie = movieKeywordsFixture as RawMovieKeywords;
const rawTv = tvKeywordsFixture as RawTvKeywords;
const rawKeyword = keywordFixture as RawKeyword;

afterEach(() => vi.unstubAllGlobals());

function stubJson(body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapKeyword", () => {
  it("keeps only id and name", () => {
    expect(mapKeyword({ id: 9715, name: "superhero" })).toEqual({ id: 9715, name: "superhero" });
  });
});

describe("getMovieKeywords", () => {
  it("reads the `keywords` array of /movie/{id}/keywords", async () => {
    const fetchMock = stubJson(rawMovie);
    const keywords = await getMovieKeywords(969681);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/movie/969681/keywords");
    expect(keywords).toHaveLength(rawMovie.keywords.length);
    expect(keywords.some((k) => k.id === 9715 && k.name === "superhero")).toBe(true);
  });
});

describe("getTvKeywords", () => {
  it("reads the `results` array of /tv/{id}/keywords, which is where tv puts the same list", async () => {
    const fetchMock = stubJson(rawTv);
    const keywords = await getTvKeywords(51025);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/51025/keywords");
    expect(keywords).toEqual(rawTv.results.map((k) => ({ id: k.id, name: k.name })));
  });

  it("returns an empty array when TMDB has no keywords for the show", async () => {
    stubJson({ id: 51025, results: [] });
    await expect(getTvKeywords(51025)).resolves.toEqual([]);
  });
});

describe("getKeyword", () => {
  it("fetches /keyword/{id} and maps it", async () => {
    const fetchMock = stubJson(rawKeyword);
    const keyword = await getKeyword(9715);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/keyword/9715");
    expect(keyword).toEqual({ id: 9715, name: "superhero" });
  });

  it("lets a TMDB 404 surface as a TmdbError so the route can call notFound()", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }),
    );
    await expect(getKeyword(999999999)).rejects.toMatchObject({ name: "TmdbError", status: 404 });
  });
});
