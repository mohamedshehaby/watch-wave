import { afterEach, describe, expect, it, vi } from "vitest";
import popular from "./__fixtures__/tv-popular.json";
import details from "./__fixtures__/tv-details-51025.json";
import gotDetails from "./__fixtures__/tv-details-1399.json";
import genresFixture from "./__fixtures__/genres-tv.json";
import {
  getTvShowDetails, getTvShows, isTvListKind, mapTvShowDetails, mapTvShowSummary, TV_LISTS,
} from "@/lib/tmdb/series";
import { CREATOR_JOB } from "@/lib/types";
import type { RawPaginated, RawTvDetailsWithCredits, RawTvSummary } from "@/lib/tmdb/types.raw";

const genreMap = new Map<number, string>(genresFixture.genres.map((g) => [g.id, g.name]));
const rawList = popular as RawPaginated<RawTvSummary>;
const rawDetails = details as unknown as RawTvDetailsWithCredits;
const rawGot = gotDetails as unknown as RawTvDetailsWithCredits;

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

describe("mapTvShowDetails episodeRunTime", () => {
  it("takes the first episode_run_time entry", () => {
    expect(mapTvShowDetails(rawDetails).episodeRunTime).toBe(32);
  });

  it("is null when TMDB sends an empty list", () => {
    expect(mapTvShowDetails(rawGot).episodeRunTime).toBeNull();
  });

  it("skips zero entries", () => {
    expect(mapTvShowDetails({ ...rawDetails, episode_run_time: [0, 45, 50] }).episodeRunTime).toBe(45);
    expect(mapTvShowDetails({ ...rawDetails, episode_run_time: [0] }).episodeRunTime).toBeNull();
  });
});

describe("mapTvShowDetails lastEpisodeRuntime", () => {
  it("is the last regular episode's length, null when TMDB has none or it is a special", () => {
    expect(mapTvShowDetails(rawGot).lastEpisodeRuntime).toBe(80);
    expect(mapTvShowDetails(rawDetails).lastEpisodeRuntime).toBeNull();
    const special = { ...rawGot.last_episode_to_air!, season_number: 0 };
    expect(mapTvShowDetails({ ...rawGot, last_episode_to_air: special }).lastEpisodeRuntime).toBeNull();
    expect(mapTvShowDetails({ ...rawGot, last_episode_to_air: null }).lastEpisodeRuntime).toBeNull();
  });
});

describe("mapTvShowDetails status and airings", () => {
  it("maps an ended show: status, its finale as the last airing, nothing next", () => {
    const show = mapTvShowDetails(rawGot);
    expect(show.status).toBe("Ended");
    expect(show.nextEpisode).toBeNull();
    expect(show.lastEpisode).toEqual({
      seasonNumber: 8, episodeNumber: 6, name: "The Iron Throne", airDate: "2019-05-19",
      stillPath: "/zBi2O5EJfgTS6Ae0HdAYLm9o2nf.jpg",
    });
  });

  it("maps a scheduled next episode (hand-edited copy of the returning 51025)", () => {
    const next = { ...rawDetails.last_episode_to_air!, episode_number: 44, name: "Episode 44", air_date: "2026-12-10" };
    const show = mapTvShowDetails({ ...rawDetails, next_episode_to_air: next });
    expect(show.status).toBe("Returning Series");
    expect(show.lastEpisode).toMatchObject({ seasonNumber: 22, episodeNumber: 43, airDate: "2026-03-14" });
    expect(show.nextEpisode).toEqual({
      seasonNumber: 22, episodeNumber: 44, name: "Episode 44", airDate: "2026-12-10", stillPath: null,
    });
  });

  it("drops a season-0 or episode-0 airing and turns an empty date into null", () => {
    const base = rawGot.last_episode_to_air!;
    const special = mapTvShowDetails({ ...rawGot, last_episode_to_air: { ...base, season_number: 0 } });
    expect(special.lastEpisode).toBeNull();
    const zero = mapTvShowDetails({ ...rawGot, next_episode_to_air: { ...base, episode_number: 0 } });
    expect(zero.nextEpisode).toBeNull();
    const undated = mapTvShowDetails({ ...rawGot, next_episode_to_air: { ...base, air_date: "" } });
    expect(undated.nextEpisode).toMatchObject({ seasonNumber: 8, episodeNumber: 6, airDate: null });
  });
});

describe("mapTvShowDetails creators and networks", () => {
  it("maps created_by to CrewMember rows with the synthetic Creator job", () => {
    const show = mapTvShowDetails(rawGot);
    expect(show.creators).toEqual(
      rawGot.created_by.map((c) => ({
        id: c.id, name: c.name, job: CREATOR_JOB, profilePath: c.profile_path,
      })),
    );
    expect(show.creators.map((c) => c.name)).toEqual(["David Benioff", "D. B. Weiss"]);
  });

  it("maps networks to id/name/logoPath", () => {
    const show = mapTvShowDetails(rawGot);
    expect(show.networks).toEqual([{ id: 49, name: "HBO", logoPath: rawGot.networks[0].logo_path }]);
  });

  it("returns an empty creators list for a show TMDB credits to nobody", () => {
    const show = mapTvShowDetails(rawDetails);
    expect(show.creators).toEqual([]);
    expect(show.networks).toHaveLength(rawDetails.networks.length);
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
