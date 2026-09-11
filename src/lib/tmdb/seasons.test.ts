import { afterEach, describe, expect, it, vi } from "vitest";
import seasonFixture from "./__fixtures__/tv-season-1399-1.json";
import episodeFixture from "./__fixtures__/tv-episode-1399-1-1.json";
import {
  GUEST_STAR_LIMIT,
  getEpisodeDetails,
  getSeasonDetails,
  mapEpisode,
  mapEpisodeDetails,
  mapSeasonDetails,
} from "@/lib/tmdb/seasons";
import type { RawCastMember, RawEpisodeDetails, RawSeasonDetails } from "@/lib/tmdb/types.raw";

const rawSeason = seasonFixture as unknown as RawSeasonDetails;
const rawEpisode = episodeFixture as unknown as RawEpisodeDetails;

afterEach(() => vi.unstubAllGlobals());

describe("mapEpisode", () => {
  it("maps snake_case fields onto the domain shape", () => {
    const raw = rawSeason.episodes[0];
    expect(mapEpisode(raw)).toEqual({
      id: raw.id,
      name: raw.name,
      overview: raw.overview,
      episodeNumber: raw.episode_number,
      seasonNumber: raw.season_number,
      airDate: raw.air_date,
      runtime: raw.runtime,
      stillPath: raw.still_path,
      rating: raw.vote_average,
    });
  });

  it("keeps a null runtime, still and air date as null", () => {
    const raw = { ...rawSeason.episodes[0], runtime: null, still_path: null, air_date: null };
    const episode = mapEpisode(raw);
    expect(episode.runtime).toBeNull();
    expect(episode.stillPath).toBeNull();
    expect(episode.airDate).toBeNull();
  });
});

describe("mapSeasonDetails", () => {
  it("maps the season and every episode, ordered by episode number", () => {
    const season = mapSeasonDetails(rawSeason);
    expect(season.seasonNumber).toBe(1);
    expect(season.name).toBe(rawSeason.name);
    expect(season.posterPath).toBe(rawSeason.poster_path);
    expect(season.airDate).toBe(rawSeason.air_date);
    expect(season.episodes).toHaveLength(rawSeason.episodes.length);
    expect(season.episodes.map((e) => e.episodeNumber)).toEqual(
      [...season.episodes.map((e) => e.episodeNumber)].sort((a, b) => a - b),
    );
  });

  it("derives episodeCount from the episodes array, since TMDB omits it here", () => {
    expect(rawSeason).not.toHaveProperty("episode_count");
    expect(mapSeasonDetails(rawSeason).episodeCount).toBe(rawSeason.episodes.length);
  });
});

describe("mapEpisodeDetails", () => {
  it("maps guest stars through the shared cast mapper and caps them", () => {
    const episode = mapEpisodeDetails(rawEpisode);
    expect(GUEST_STAR_LIMIT).toBe(12);
    expect(episode.guestStars.length).toBeLessThanOrEqual(GUEST_STAR_LIMIT);
    expect(episode.guestStars.length).toBeGreaterThan(0);

    // guestStars[0] is the LOWEST-order guest star, which need not be guest_stars[0].
    const first = [...rawEpisode.guest_stars].sort((a, b) => a.order - b.order)[0];
    expect(episode.guestStars[0]).toEqual({
      id: first.id,
      name: first.name,
      character: first.character ?? null,
      profilePath: first.profile_path,
      order: first.order,
    });
  });

  it("sorts guest stars by order and honours an explicit limit", () => {
    const episode = mapEpisodeDetails(rawEpisode, 3);
    expect(episode.guestStars).toHaveLength(3);
    expect(episode.guestStars.map((g) => g.order)).toEqual(
      [...episode.guestStars.map((g) => g.order)].sort((a, b) => a - b),
    );
  });

  it("tolerates a missing guest_stars array", () => {
    const { guest_stars: _g, ...raw } = rawEpisode;
    expect(mapEpisodeDetails(raw as RawEpisodeDetails).guestStars).toEqual([]);
  });

  it("sorts out-of-order guest stars by order (synthetic data, independent of the fixture's own ordering)", () => {
    // The recorded fixture's guest_stars happen to already be ascending by order, which makes
    // order-based assertions against it tautological (true whether or not mapEpisodeDetails
    // actually sorts). Build a raw array whose order is deliberately scrambled so this test can
    // only pass if the mapper sorts.
    const outOfOrderGuestStars: RawCastMember[] = [
      { id: 5, name: "Fifth", character: "E", profile_path: null, order: 5 },
      { id: 1, name: "First", character: "A", profile_path: null, order: 1 },
      { id: 3, name: "Third", character: "C", profile_path: null, order: 3 },
    ];
    const raw: RawEpisodeDetails = { ...rawEpisode, guest_stars: outOfOrderGuestStars };

    const episode = mapEpisodeDetails(raw);

    expect(episode.guestStars.map((g) => g.order)).toEqual([1, 3, 5]);
    expect(episode.guestStars.map((g) => g.id)).toEqual([1, 3, 5]);
  });
});

describe("getters", () => {
  it("getSeasonDetails hits /tv/:id/season/:n", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawSeason });
    vi.stubGlobal("fetch", fetchMock);
    const season = await getSeasonDetails(1399, 1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1");
    expect(season.episodes).toHaveLength(rawSeason.episodes.length);
  });

  it("getEpisodeDetails hits /tv/:id/season/:n/episode/:e and accepts string ids", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawEpisode });
    vi.stubGlobal("fetch", fetchMock);
    const episode = await getEpisodeDetails("1399", "1", "1");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1/episode/1");
    expect(episode.episodeNumber).toBe(rawEpisode.episode_number);
  });
});
