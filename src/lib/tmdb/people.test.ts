import { afterEach, describe, expect, it, vi } from "vitest";
import personFixture from "./__fixtures__/person-287.json";
import creditsFixture from "./__fixtures__/person-287-combined-credits.json";
import movieGenres from "./__fixtures__/genres-movie.json";
import tvGenres from "./__fixtures__/genres-tv.json";
import { getPerson, getPersonFilmography, mapFilmography, mapPerson } from "@/lib/tmdb/people";
import type { RawCombinedCredit, RawCombinedCredits, RawPerson } from "@/lib/tmdb/types.raw";

const rawPerson = personFixture as RawPerson;
const rawCredits = creditsFixture as RawCombinedCredits;
const movieMap = new Map<number, string>(movieGenres.genres.map((g) => [g.id, g.name]));
const tvMap = new Map<number, string>(tvGenres.genres.map((g) => [g.id, g.name]));

const credit = (over: Partial<RawCombinedCredit>): RawCombinedCredit => ({
  id: 1, media_type: "movie", title: "A", overview: "", poster_path: null, backdrop_path: null,
  release_date: "2020-01-01", vote_average: 7, genre_ids: [], character: "X", ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("mapPerson", () => {
  it("maps snake_case fields", () => {
    expect(mapPerson(rawPerson)).toEqual({
      id: rawPerson.id, name: rawPerson.name, biography: rawPerson.biography,
      birthday: rawPerson.birthday, deathday: rawPerson.deathday, placeOfBirth: rawPerson.place_of_birth,
      profilePath: rawPerson.profile_path, knownForDepartment: rawPerson.known_for_department,
    });
  });
});

describe("mapFilmography", () => {
  it("splits by media type using the right title/date fields and genre maps", () => {
    const fm = mapFilmography(rawCredits, movieMap, tvMap);
    expect(fm.movies.length + fm.series.length).toBeGreaterThan(0);
    for (const m of fm.movies) expect(m.mediaType).toBe("movie");
    for (const s of fm.series) expect(s.mediaType).toBe("tv");
    const tvRaw = rawCredits.cast.find((c) => c.media_type === "tv");
    if (tvRaw) {
      const mapped = fm.series.find((s) => s.id === tvRaw.id);
      expect(mapped?.title).toBe(tvRaw.name);
    }
  });

  it("dedupes the same title and joins characters", () => {
    const raw: RawCombinedCredits = { id: 1, cast: [
      credit({ id: 5, character: "Tyler" }), credit({ id: 5, character: "Narrator" }),
    ] };
    const fm = mapFilmography(raw, movieMap, tvMap);
    expect(fm.movies).toHaveLength(1);
    expect(fm.movies[0].character).toBe("Tyler / Narrator");
  });

  it("does not repeat a character when joining more than two credits", () => {
    const raw: RawCombinedCredits = { id: 1, cast: [
      credit({ id: 5, character: "Tyler" }), credit({ id: 5, character: "Narrator" }), credit({ id: 5, character: "Tyler" }),
    ] };
    const fm = mapFilmography(raw, movieMap, tvMap);
    expect(fm.movies[0].character).toBe("Tyler / Narrator");
  });

  it("sorts by date descending with undated entries last", () => {
    const raw: RawCombinedCredits = { id: 1, cast: [
      credit({ id: 1, release_date: "2001-01-01" }),
      credit({ id: 2, release_date: undefined }),
      credit({ id: 3, release_date: "2019-05-05" }),
      credit({ id: 4, media_type: "tv", name: "S", first_air_date: "2010-01-01", title: undefined }),
    ] };
    const fm = mapFilmography(raw, movieMap, tvMap);
    expect(fm.movies.map((m) => m.id)).toEqual([3, 1, 2]);
    expect(fm.series.map((s) => s.id)).toEqual([4]);
    expect(fm.series[0].releaseDate).toBe("2010-01-01");
  });
});

describe("getters", () => {
  it("getPerson hits /person/:id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawPerson });
    vi.stubGlobal("fetch", fetchMock);
    expect((await getPerson(287)).name).toBe(rawPerson.name);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/person/287");
  });

  it("getPersonFilmography fetches both genre maps and the combined credits", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const body = url.includes("/genre/movie/list") ? movieGenres
        : url.includes("/genre/tv/list") ? tvGenres
        : rawCredits;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", fetchMock);
    const fm = await getPersonFilmography(287);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/person/287/combined_credits"))).toBe(true);
    expect(fm.movies.length + fm.series.length).toBe(
      new Set(rawCredits.cast.map((c) => `${c.media_type}-${c.id}`)).size,
    );
  });
});
