import { afterEach, describe, expect, it, vi } from "vitest";
import genresMovie from "./__fixtures__/genres-movie.json";
import genresTv from "./__fixtures__/genres-tv.json";
import trendingMovieWeek from "./__fixtures__/trending-movie-week.json";
import trendingPersonDay from "./__fixtures__/trending-person-day.json";
import trendingTvDay from "./__fixtures__/trending-tv-day.json";
import { getTrendingMedia, getTrendingPeople, mapTrendingPerson } from "@/lib/tmdb/trending";
import type {
  RawMovieSummary,
  RawPaginated,
  RawTrendingPerson,
  RawTvSummary,
} from "@/lib/tmdb/types.raw";

const rawMovies = trendingMovieWeek as RawPaginated<RawMovieSummary>;
const rawTv = trendingTvDay as RawPaginated<RawTvSummary>;
const rawPeople = trendingPersonDay as RawPaginated<RawTrendingPerson>;

afterEach(() => vi.unstubAllGlobals());

function stubSequence(bodies: unknown[]) {
  const fn = vi.fn();
  for (const b of bodies) fn.mockResolvedValueOnce({ ok: true, status: 200, json: async () => b });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("mapTrendingPerson", () => {
  it("maps a PersonSummary and caps known-for titles at three", () => {
    const person = mapTrendingPerson({
      id: 6384,
      name: "Keanu Reeves",
      profile_path: "/p.jpg",
      known_for_department: "Acting",
      known_for: [
        { media_type: "movie", title: "The Matrix" },
        { media_type: "tv", name: "Swedish Dicks" },
        { media_type: "movie", title: "John Wick" },
        { media_type: "movie", title: "Speed" },
      ],
    });
    expect(person).toEqual({
      id: 6384,
      name: "Keanu Reeves",
      profilePath: "/p.jpg",
      knownForDepartment: "Acting",
      knownFor: ["The Matrix", "Swedish Dicks", "John Wick"],
    });
  });

  it("defaults the optional fields TMDB may omit", () => {
    expect(mapTrendingPerson({ id: 1, name: "Nobody" })).toEqual({
      id: 1,
      name: "Nobody",
      profilePath: null,
      knownForDepartment: null,
      knownFor: [],
    });
  });
});

describe("getTrendingMedia", () => {
  it("fetches /trending/movie/week and maps a Paginated<MediaSummary>", async () => {
    const fetchMock = stubSequence([genresMovie, rawMovies]);
    const page = await getTrendingMedia("movie", "week");
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/trending/movie/week") && u.includes("page=1"))).toBe(true);
    expect(page.items).toHaveLength(rawMovies.results.length);
    expect(page.items[0].mediaType).toBe("movie");
    expect(page.totalPages).toBe(rawMovies.total_pages);
  });

  it("fetches /trending/tv/{window} for series and forwards the page", async () => {
    const fetchMock = stubSequence([genresTv, rawTv]);
    const page = await getTrendingMedia("tv", "day", 2);
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("/trending/tv/day") && u.includes("page=2"))).toBe(true);
    expect(page.items[0].mediaType).toBe("tv");
  });
});

describe("getTrendingPeople", () => {
  it("fetches /trending/person/{window} with no genre map and maps PersonSummary items", async () => {
    const fetchMock = stubSequence([rawPeople]);
    const page = await getTrendingPeople("day");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/trending/person/day");
    expect(page.items).toHaveLength(rawPeople.results.length);
    expect(page.items[0].name).toBe(rawPeople.results[0].name);
    expect(page.items[0].knownFor.length).toBeLessThanOrEqual(3);
    expect(page.totalResults).toBe(rawPeople.total_results);
  });
});
