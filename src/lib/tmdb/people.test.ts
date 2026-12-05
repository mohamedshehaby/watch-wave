import { afterEach, describe, expect, it, vi } from "vitest";
import personFixture from "./__fixtures__/person-287.json";
import creditsFixture from "./__fixtures__/person-287-combined-credits.json";
import gilliganFixture from "./__fixtures__/person-66633-combined-credits.json";
import popularFixture from "./__fixtures__/person-popular-1.json";
import movieGenres from "./__fixtures__/genres-movie.json";
import tvGenres from "./__fixtures__/genres-tv.json";
import {
  getPerson, getPersonCredits, getPersonFilmography, getPopularPeople, mapFilmography, mapPerson, mapPersonCredits,
  mapPersonSummary,
} from "@/lib/tmdb/people";
import type {
  RawCombinedCredit, RawCombinedCredits, RawPaginated, RawPerson, RawPersonSummary,
} from "@/lib/tmdb/types.raw";

const rawPerson = personFixture as RawPerson;
const rawCredits = creditsFixture as RawCombinedCredits;
const rawPopular = popularFixture as unknown as RawPaginated<RawPersonSummary>;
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
    const raw: RawCombinedCredits = { id: 1, crew: [], cast: [
      credit({ id: 5, character: "Tyler" }), credit({ id: 5, character: "Narrator" }),
    ] };
    const fm = mapFilmography(raw, movieMap, tvMap);
    expect(fm.movies).toHaveLength(1);
    expect(fm.movies[0].character).toBe("Tyler / Narrator");
  });

  it("does not repeat a character when joining more than two credits", () => {
    const raw: RawCombinedCredits = { id: 1, crew: [], cast: [
      credit({ id: 5, character: "Tyler" }), credit({ id: 5, character: "Narrator" }), credit({ id: 5, character: "Tyler" }),
    ] };
    const fm = mapFilmography(raw, movieMap, tvMap);
    expect(fm.movies[0].character).toBe("Tyler / Narrator");
  });

  it("sorts by date descending with undated entries last", () => {
    const raw: RawCombinedCredits = { id: 1, crew: [], cast: [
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

describe("mapPersonCredits", () => {
  it("flattens every cast and crew entry, keeping dates, roles and the adult flag", () => {
    const credits = mapPersonCredits(rawCredits);
    expect(credits.filter((c) => c.kind === "cast")).toHaveLength(157);
    expect(credits.filter((c) => c.kind === "crew")).toHaveLength(99);
    expect(credits[0]).toEqual({
      kind: "cast", mediaType: "movie", id: 63, title: "Twelve Monkeys", posterPath: "/gt3iyguaCIw8DpQZI1LIN5TohM2.jpg",
      date: "1995-12-29", genreIds: [878, 53, 9648], adult: false, character: "Jeffrey Goines",
    });
    expect(credits.find((c) => c.mediaType === "tv" && c.id === 54)).toEqual({
      kind: "cast", mediaType: "tv", id: 54, title: "Growing Pains", posterPath: "/dhzttMAkFTFAax2CTBAql1CaaXB.jpg",
      date: "1985-09-24", genreIds: [35], adult: false, character: "Jeff",
    });
    expect(credits.find((c) => c.kind === "crew" && c.id === 1422)).toEqual({
      kind: "crew", mediaType: "movie", id: 1422, title: "The Departed", posterPath: "/nT97ifVT2J1yMQmeq20Qblg61T.jpg",
      date: "2006-10-04", genreIds: [18, 53, 80], adult: false, job: "Producer", department: "Production",
    });
  });

  it("does not dedupe: a title credited twice stays twice", () => {
    const credits = mapPersonCredits(rawCredits);
    expect(credits.filter((c) => c.mediaType === "movie" && c.id === 1457866).map((c) => c.kind)).toEqual(["cast", "crew"]);
  });

  it("defaults a missing title, date, character, job, department and adult flag", () => {
    const raw: RawCombinedCredits = {
      id: 1,
      cast: [credit({ title: undefined, release_date: undefined, character: null })],
      crew: [credit({ id: 2, media_type: "tv", title: undefined, name: undefined, character: undefined })],
    };
    expect(mapPersonCredits(raw)).toEqual([
      { kind: "cast", mediaType: "movie", id: 1, title: "", posterPath: null, date: "", genreIds: [], adult: false, character: "" },
      { kind: "crew", mediaType: "tv", id: 2, title: "", posterPath: null, date: "", genreIds: [], adult: false, job: "", department: "" },
    ]);
  });

  it("pins TMDB's job strings for a director and series creator (Vince Gilligan, person 66633)", () => {
    const credits = mapPersonCredits(gilliganFixture as RawCombinedCredits);
    const jobs = (mediaType: string, id: number) =>
      credits.flatMap((c) => (c.kind === "crew" && c.mediaType === mediaType && c.id === id ? [`${c.department}/${c.job}`] : []));
    expect(jobs("movie", 559969)).toEqual(["Writing/Writer", "Directing/Director", "Production/Producer"]); // El Camino
    expect(jobs("movie", 12257)).toEqual(["Writing/Screenplay"]); // Home Fries
    expect(jobs("tv", 1396)).toEqual(["Writing/Writer", "Production/Executive Producer", "Directing/Director", "Creator/Creator"]);
    expect(credits.find((c) => c.mediaType === "tv" && c.id === 1396)?.date).toBe("2008-01-20");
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

describe("getPersonCredits", () => {
  it("makes exactly the request getPersonFilmography makes, so the person page and the feed share a cache entry", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const body = url.includes("/genre/movie/list") ? movieGenres
        : url.includes("/genre/tv/list") ? tvGenres
        : rawCredits;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal("fetch", fetchMock);
    const credits = await getPersonCredits(287);
    expect(credits).toHaveLength(256);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/person/287/combined_credits");
    fetchMock.mockClear();
    await getPersonFilmography(287);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain(url);
  });
});

describe("mapPersonSummary", () => {
  it("maps a recorded /person/popular entry to a PersonSummary", () => {
    const raw = rawPopular.results[0];
    expect(mapPersonSummary(raw)).toEqual({
      id: raw.id,
      name: raw.name,
      profilePath: raw.profile_path,
      knownForDepartment: raw.known_for_department ?? null,
      knownFor: (raw.known_for ?? [])
        .map((k) => (k.media_type === "movie" ? k.title : k.name))
        .filter((t): t is string => Boolean(t))
        .slice(0, 3),
    });
  });

  it("defaults a missing photo, department and known-for list", () => {
    expect(mapPersonSummary({ id: 1, name: "Nobody", profile_path: null })).toEqual({
      id: 1,
      name: "Nobody",
      profilePath: null,
      knownForDepartment: null,
      knownFor: [],
    });
  });

  it("caps known-for at three titles and uses name for tv entries", () => {
    expect(
      mapPersonSummary({
        id: 2,
        name: "Busy Person",
        profile_path: "/p.jpg",
        known_for_department: "Acting",
        known_for: [
          { media_type: "movie", title: "One" },
          { media_type: "tv", name: "Two" },
          { media_type: "movie", title: "Three" },
          { media_type: "movie", title: "Four" },
        ],
      }).knownFor,
    ).toEqual(["One", "Two", "Three"]);
  });
});

describe("getPopularPeople", () => {
  it("fetches /person/popular and returns a Paginated<PersonSummary>", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawPopular });
    vi.stubGlobal("fetch", fetchMock);

    const page = await getPopularPeople(2);

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/person/popular");
    expect(url).toContain("page=2");
    expect(page.items).toHaveLength(rawPopular.results.length);
    expect(page.items[0]).toEqual(mapPersonSummary(rawPopular.results[0]));
    expect(page.page).toBe(rawPopular.page);
    expect(page.totalPages).toBe(rawPopular.total_pages);
    expect(page.totalResults).toBe(rawPopular.total_results);
  });

  it("defaults to page 1", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawPopular });
    vi.stubGlobal("fetch", fetchMock);
    await getPopularPeople();
    expect(String(fetchMock.mock.calls[0][0])).toContain("page=1");
  });
});
