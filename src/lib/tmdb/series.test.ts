import { afterEach, describe, expect, it, vi } from "vitest";
import popular from "./__fixtures__/tv-popular.json";
import details from "./__fixtures__/tv-details-51025.json";
import genresFixture from "./__fixtures__/genres-tv.json";
import {
  getTvShowDetails, getTvShows, isTvListKind, mapTvShowDetails, mapTvShowSummary, TV_LISTS,
} from "@/lib/tmdb/series";
import type { RawPaginated, RawTvDetails, RawTvSummary } from "@/lib/tmdb/types.raw";

const genreMap = new Map<number, string>(genresFixture.genres.map((g) => [g.id, g.name]));
const rawList = popular as RawPaginated<RawTvSummary>;
const rawDetails = details as RawTvDetails;

afterEach(() => vi.unstubAllGlobals());

describe("mapTvShowSummary", () => {
  it("uses name and first_air_date as title and releaseDate", () => {
    const raw = rawList.results[0];
    const show = mapTvShowSummary(raw, genreMap);
    expect(show).toMatchObject({
      mediaType: "tv", id: raw.id, title: raw.name, releaseDate: raw.first_air_date ?? "",
      rating: raw.vote_average, posterPath: raw.poster_path, backdropPath: raw.backdrop_path,
    });
    expect(show.genres.length).toBeLessThanOrEqual(3);
  });
});

describe("mapTvShowDetails", () => {
  it("maps name, original_name and seasons", () => {
    const show = mapTvShowDetails(rawDetails);
    expect(show.title).toBe(rawDetails.name);
    expect(show.originalTitle).toBe(rawDetails.original_name);
    expect(show.numberOfSeasons).toBe(rawDetails.number_of_seasons);
    expect(show.numberOfEpisodes).toBe(rawDetails.number_of_episodes);
    expect(show.seasons[0]).toEqual({
      id: rawDetails.seasons[0].id,
      name: rawDetails.seasons[0].name,
      overview: rawDetails.seasons[0].overview,
      seasonNumber: rawDetails.seasons[0].season_number,
      episodeCount: rawDetails.seasons[0].episode_count,
      airDate: rawDetails.seasons[0].air_date,
      posterPath: rawDetails.seasons[0].poster_path,
    });
  });
});

describe("list kinds and getters", () => {
  it("guards list kinds", () => {
    expect(isTvListKind("airing_today")).toBe(true);
    expect(isTvListKind("airing_today_series")).toBe(false);
    expect(TV_LISTS.on_the_air).toBe("/tv/on_the_air");
  });

  it("getTvShows returns a Paginated page", async () => {
    const fn = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => genresFixture })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => rawList });
    vi.stubGlobal("fetch", fn);
    const page = await getTvShows("popular");
    expect(page.items[0].mediaType).toBe("tv");
    expect(page.totalPages).toBe(rawList.total_pages);
  });

  it("getTvShowDetails maps the response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawDetails }));
    expect((await getTvShowDetails(51025)).title).toBe(rawDetails.name);
  });
});
